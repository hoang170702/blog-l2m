// Tests for tienlen-deal. Run: npx --yes deno@2 test --allow-env supabase/functions/tienlen-deal/

import {
  b64urlEncode,
  canonicalJson,
  computeSeed,
  createDealResponse,
  dealHands,
  type DealResponse,
  HmacStream,
  importPublicKey,
  importSigningKey,
  importVerifyKey,
  openFrom,
  type PlayerKey,
  sha256,
  shuffledDeck,
  signedCardText,
  signText,
  toHex,
  verifyText,
} from "./deal.ts";
import { createHandler, type Env, MAX_BODY_BYTES } from "./handler.ts";

const encoder = new TextEncoder();

// ---------- helpers ----------

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  assert(a === e, `${message}: expected ${e}, got ${a}`);
}

async function rejects(promise: Promise<unknown>, message: string) {
  let threw = false;
  try {
    await promise;
  } catch {
    threw = true;
  }
  assert(threw, message);
}

function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

interface TestPlayer {
  playerId: string;
  pair: CryptoKeyPair;
  publicJwk: JsonWebKey;
  nonce: Uint8Array;
}

async function makePlayers(count: number): Promise<TestPlayer[]> {
  const players: TestPlayer[] = [];
  for (let i = 0; i < count; i++) {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    players.push({
      playerId: `p${i}`,
      pair,
      publicJwk,
      nonce: randomBytes(32),
    });
  }
  return players;
}

async function toPlayerKeys(players: TestPlayer[]): Promise<PlayerKey[]> {
  const keys = await Promise.all(
    players.map(async (player) => {
      const { raw, key } = await importPublicKey(player.publicJwk);
      return { playerId: player.playerId, publicKey: raw, key };
    }),
  );
  return keys;
}

async function signingPair() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return {
    privateJwk,
    signKey: await importSigningKey(privateJwk),
    verifyKey: await importVerifyKey(publicJwk),
  };
}

const DEAL_SECRET = randomBytes(32);

function b64std(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function dealFor(players: TestPlayer[], gameId = "room-1") {
  const roster = await toPlayerKeys(players);
  const nonces = players.map((player) => player.nonce);
  const seed = await computeSeed(
    gameId,
    roster.map(({ playerId, publicKey }) => ({ playerId, publicKey })),
    nonces,
  );
  return {
    roster,
    nonces,
    seed,
    dealt: await dealHands(DEAL_SECRET, seed, players.length),
  };
}

// ---------- deal logic ----------

Deno.test("deal is deterministic for the same input", async () => {
  const players = await makePlayers(4);
  const first = await dealFor(players);
  const second = await dealFor(players);
  assertEquals(
    first.dealt,
    second.dealt,
    "same roster and nonces must give the same hands and starter",
  );
  assertEquals(
    toHex(first.seed),
    toHex(second.seed),
    "same input must give the same seed",
  );
});

Deno.test("a changed nonce changes the seed and the deal", async () => {
  const players = await makePlayers(4);
  const before = await dealFor(players);
  const changed = players.map((
    player,
    index,
  ) => (index === 2 ? { ...player, nonce: randomBytes(32) } : player));
  const after = await dealFor(changed);
  assert(
    toHex(before.seed) !== toHex(after.seed),
    "a new nonce must change the seed",
  );
  assert(
    JSON.stringify(before.dealt.hands) !== JSON.stringify(after.dealt.hands),
    "a new nonce must change the hands",
  );
});

Deno.test("four players: every card 0..51 is dealt exactly once, 13 each", async () => {
  const players = await makePlayers(4);
  const { dealt } = await dealFor(players);
  const all = dealt.hands.flat().sort((a, b) => a - b);
  assertEquals(
    all,
    Array.from({ length: 52 }, (_, i) => i),
    "the four hands must partition the deck",
  );
  assertEquals(
    dealt.hands.map((hand) => hand.length),
    [13, 13, 13, 13],
    "hand sizes",
  );
});

Deno.test("two and three players: 13 cards each, no duplicates, rest of the deck undealt", async () => {
  for (const count of [2, 3]) {
    const players = await makePlayers(count);
    const { dealt } = await dealFor(players);
    const all = dealt.hands.flat();
    assertEquals(
      dealt.hands.map((hand) => hand.length),
      Array(count).fill(13),
      `hand sizes for ${count} players`,
    );
    assertEquals(
      new Set(all).size,
      all.length,
      `no duplicates for ${count} players`,
    );
    assert(
      all.every((card) => Number.isInteger(card) && card >= 0 && card <= 51),
      "cards are ids 0..51",
    );
  }
});

Deno.test("starter is the seat holding 3♠ (card 0), and seat 0 when 3♠ is undealt", async () => {
  for (const count of [2, 3, 4]) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const players = await makePlayers(count);
      const { dealt } = await dealFor(players);
      const holder = dealt.hands.findIndex((hand) => hand.includes(0));
      const expected = holder === -1 ? 0 : holder;
      assertEquals(dealt.starterSeat, expected, `starter for ${count} players`);
    }
  }
});

Deno.test("threeSpadesSeat is the holder of 3♠, or null when 3♠ is undealt; starterSeat follows it", async () => {
  let sawNull = false;
  let sawSeat = false;
  for (const count of [2, 3, 4]) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const players = await makePlayers(count);
      const { dealt, seed } = await dealFor(players);
      const holder = dealt.hands.findIndex((hand) => hand.includes(0));
      const expected = holder === -1 ? null : holder;
      assertEquals(
        dealt.threeSpadesSeat,
        expected,
        `threeSpadesSeat for ${count} players`,
      );
      assertEquals(
        dealt.starterSeat,
        expected ?? 0,
        `starterSeat for ${count} players`,
      );
      if (expected === null) sawNull = true;
      else sawSeat = true;
      const signKey = await signingPair();
      const response = await createDealResponse(
        {
          gameId: "room-1",
          roster: await toPlayerKeys(players),
          nonces: players.map((p) => p.nonce),
          seat: 0,
        },
        DEAL_SECRET,
        signKey.signKey,
      );
      assertEquals(
        response.manifest.threeSpadesSeat,
        expected,
        "manifest carries threeSpadesSeat",
      );
      assertEquals(seed.length, 32, "seed is 32 bytes");
    }
  }
  assert(
    sawNull && sawSeat,
    "both the dealt and the undealt cases were exercised",
  );
});

Deno.test("the manifest signature covers threeSpadesSeat", async () => {
  const players = await makePlayers(2);
  const signKey = await signingPair();
  const response = await createDealResponse(
    {
      gameId: "room-1",
      roster: await toPlayerKeys(players),
      nonces: players.map((p) => p.nonce),
      seat: 0,
    },
    DEAL_SECRET,
    signKey.signKey,
  );
  const other = response.manifest.threeSpadesSeat === 1 ? 0 : 1;
  const moved = { ...response.manifest, threeSpadesSeat: other };
  assert(
    await verifyText(
      signKey.verifyKey,
      canonicalJson(response.manifest),
      response.manifestSig,
    ),
    "the real manifest verifies",
  );
  assert(
    !(await verifyText(
      signKey.verifyKey,
      canonicalJson(moved),
      response.manifestSig,
    )),
    "a moved threeSpadesSeat must not verify",
  );
});

Deno.test("hands are sorted ascending by strength (rank * 4 + suit), as rules.ts sorts them", async () => {
  const players = await makePlayers(4);
  const { dealt } = await dealFor(players);
  const strength = (card: number) => (card % 13) * 4 + Math.floor(card / 13);
  for (const hand of dealt.hands) {
    for (let i = 1; i < hand.length; i++) {
      assert(strength(hand[i - 1]) <= strength(hand[i]), "hand must be sorted");
    }
  }
});

Deno.test("shuffle draws are uniform over a fixed key (rejection sampling, no bias)", async () => {
  const stream = await HmacStream.create(new Uint8Array(32).fill(7));
  const counts = [0, 0, 0];
  const draws = 9000;
  for (let i = 0; i < draws; i++) counts[await stream.below(3)]++;
  for (const count of counts) {
    assert(
      Math.abs(count - draws / 3) < 200,
      `bucket ${count} far from ${draws / 3}`,
    );
  }
  const deck = await shuffledDeck(new Uint8Array(32).fill(7));
  assertEquals(
    [...deck].sort((a, b) => a - b),
    Array.from({ length: 52 }, (_, i) => i),
    "shuffle is a permutation",
  );
});

Deno.test("public keys: JWK and raw base64url give the same normalized form", async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const raw = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const fromJwk = await importPublicKey(jwk);
  const fromRaw = await importPublicKey(b64urlEncode(raw));
  assertEquals(fromJwk.raw, fromRaw.raw, "normalized raw key must match");
  assertEquals(
    fromJwk.raw,
    b64urlEncode(raw),
    "normalized form is the 65-byte raw point",
  );
  await rejects(importPublicKey("not-a-key"), "garbage must be rejected");
  await rejects(
    importPublicKey({ ...jwk, d: "AAAA" }),
    "a private JWK must be rejected as a public key",
  );
});

Deno.test("canonical JSON sorts keys at every level", () => {
  assertEquals(
    canonicalJson({ b: 1, a: { d: [2, 1], c: "x" } }),
    '{"a":{"c":"x","d":[2,1]},"b":1}',
    "canonical form",
  );
});

// ---------- signatures, encryption, end to end ----------

Deno.test("card and manifest signatures verify, and fail when tampered or moved to another player", async () => {
  const players = await makePlayers(4);
  const roster = await toPlayerKeys(players);
  const sign = await signingPair();
  const response = await createDealResponse(
    { gameId: "room-1", roster, nonces: players.map((p) => p.nonce), seat: 1 },
    DEAL_SECRET,
    sign.signKey,
  );
  assert(
    await verifyText(
      sign.verifyKey,
      canonicalJson(response.manifest),
      response.manifestSig,
    ),
    "manifest signature verifies",
  );

  const tampered = {
    ...response.manifest,
    starterSeat: (response.manifest.starterSeat + 1) % 4,
  };
  assert(
    !(await verifyText(
      sign.verifyKey,
      canonicalJson(tampered),
      response.manifestSig,
    )),
    "tampered manifest must fail",
  );

  const hand = await decryptHand(response, players[1], sign.verifyKey);
  const first = hand[0];
  assert(
    await verifyText(
      sign.verifyKey,
      signedCardText("room-1", response.manifest.seedHash, "p1", first.card),
      first.sig,
    ),
    "card sig verifies",
  );
  assert(
    !(await verifyText(
      sign.verifyKey,
      signedCardText("room-1", response.manifest.seedHash, "p2", first.card),
      first.sig,
    )),
    "card sig must not move to another player",
  );
  assert(
    !(await verifyText(
      sign.verifyKey,
      signedCardText(
        "room-1",
        response.manifest.seedHash,
        "p1",
        (first.card + 1) % 52,
      ),
      first.sig,
    )),
    "card sig must not match another card",
  );
  assert(
    !(await verifyText(
      sign.verifyKey,
      signedCardText("room-2", response.manifest.seedHash, "p1", first.card),
      first.sig,
    )),
    "card sig must bind the gameId",
  );
});

/** Decrypts the envelope as the seat's player and verifies every card signature. */
async function decryptHand(
  response: DealResponse,
  player: TestPlayer,
  verifyKey: CryptoKey,
) {
  const aad = encoder.encode(
    `${response.manifest.gameId}|${response.manifest.seedHash}|${player.playerId}`,
  );
  const plaintext = await openFrom(player.pair.privateKey, response.hand, aad);
  const cards = JSON.parse(new TextDecoder().decode(plaintext)) as {
    card: number;
    sig: string;
  }[];
  for (const { card, sig } of cards) {
    assert(
      await verifyText(
        verifyKey,
        signedCardText(
          response.manifest.gameId,
          response.manifest.seedHash,
          player.playerId,
          card,
        ),
        sig,
      ),
      `card ${card} sig`,
    );
  }
  return cards;
}

Deno.test("end to end: the hand decrypts only with the recipient key and matches the manifest", async () => {
  const players = await makePlayers(4);
  const roster = await toPlayerKeys(players);
  const sign = await signingPair();
  const response = await createDealResponse(
    { gameId: "room-1", roster, nonces: players.map((p) => p.nonce), seat: 2 },
    DEAL_SECRET,
    sign.signKey,
  );
  const seed = await computeSeed(
    "room-1",
    roster.map(({ playerId, publicKey }) => ({ playerId, publicKey })),
    players.map((p) => p.nonce),
  );
  assertEquals(
    response.manifest.seedHash,
    toHex(await sha256(seed)),
    "seedHash is hex SHA-256 of the seed",
  );
  assertEquals(
    response.manifest.playerIds,
    ["p0", "p1", "p2", "p3"],
    "playerIds follow roster order",
  );
  assertEquals(response.manifest.handCounts, [13, 13, 13, 13], "handCounts");

  const cards = await decryptHand(response, players[2], sign.verifyKey);
  const dealt = await dealHands(DEAL_SECRET, seed, 4);
  assertEquals(
    cards.map((c) => c.card),
    dealt.hands[2],
    "decrypted hand is the dealt hand for seat 2",
  );
  assertEquals(
    response.manifest.starterSeat,
    dealt.starterSeat,
    "manifest starterSeat",
  );

  // Another player's key cannot open seat 2's envelope.
  const aad = encoder.encode(`room-1|${response.manifest.seedHash}|p2`);
  await rejects(
    openFrom(players[0].pair.privateKey, response.hand, aad),
    "wrong key must not decrypt",
  );
  // The AAD binds the envelope to the player and game.
  await rejects(
    openFrom(
      players[2].pair.privateKey,
      response.hand,
      encoder.encode("room-1|x|p2"),
    ),
    "wrong AAD must not decrypt",
  );
});

Deno.test("signing keys: a signature from another key does not verify", async () => {
  const a = await signingPair();
  const b = await signingPair();
  const signature = await signText(a.signKey, "hello");
  assert(await verifyText(a.verifyKey, "hello", signature), "own key verifies");
  assert(
    !(await verifyText(b.verifyKey, "hello", signature)),
    "other key must not verify",
  );
});

// ---------- HTTP handler ----------

async function configuredEnv(): Promise<Env> {
  const sign = await signingPair();
  const values: Record<string, string> = {
    TIENLEN_DEAL_SECRET: b64std(DEAL_SECRET),
    TIENLEN_SIGN_KEY: JSON.stringify(sign.privateJwk),
  };
  return (name) => values[name];
}

async function validBody(
  count = 4,
  seat = 0,
): Promise<Record<string, unknown>> {
  const players = await makePlayers(count);
  return {
    gameId: "room-1",
    roster: players.map((p) => ({
      playerId: p.playerId,
      publicKey: p.publicJwk,
    })),
    nonces: players.map((p) => b64urlEncode(p.nonce)),
    seat,
  };
}

function post(
  body: unknown,
  origin = "http://localhost:4321",
  raw?: string,
): Request {
  return new Request("https://functions.test/tienlen-deal", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: raw ?? JSON.stringify(body),
  });
}

Deno.test("handler: a valid request returns 200 with the hand envelope, manifest and signature", async () => {
  const handler = createHandler(await configuredEnv());
  const response = await handler(post(await validBody(3, 1)));
  assertEquals(response.status, 200, "status");
  assertEquals(
    response.headers.get("access-control-allow-origin"),
    "http://localhost:4321",
    "localhost CORS",
  );
  assertEquals(response.headers.get("cache-control"), "no-store", "no caching");
  const json = await response.json();
  assert(
    typeof json.hand.epk === "string" && typeof json.hand.iv === "string" &&
      typeof json.hand.ct === "string",
    "envelope fields",
  );
  assertEquals(
    json.manifest.handCounts,
    [13, 13, 13],
    "hand counts for three players",
  );
  assert(typeof json.manifestSig === "string", "manifestSig present");
});

Deno.test("handler: the site origins and 127.0.0.1 are allowed, other origins get no CORS allow header", async () => {
  const handler = createHandler(await configuredEnv());
  const cloudflare = await handler(
    post(await validBody(2), "https://blog-l2m.pages.dev"),
  );
  assertEquals(
    cloudflare.headers.get("access-control-allow-origin"),
    "https://blog-l2m.pages.dev",
    "Cloudflare Pages origin",
  );
  const pages = await handler(
    post(await validBody(2), "https://hoang170702.github.io"),
  );
  assertEquals(
    pages.headers.get("access-control-allow-origin"),
    "https://hoang170702.github.io",
    "Pages origin",
  );
  const loopback = await handler(
    post(await validBody(2), "http://127.0.0.1:4399"),
  );
  assertEquals(
    loopback.headers.get("access-control-allow-origin"),
    "http://127.0.0.1:4399",
    "loopback origin",
  );
  const lookalike = await handler(
    post(await validBody(2), "https://evil-blog-l2m.pages.dev"),
  );
  assertEquals(
    lookalike.headers.get("access-control-allow-origin"),
    null,
    "another pages.dev site gets no allow header",
  );
  const other = await handler(post(await validBody(2), "https://evil.example"));
  assertEquals(
    other.headers.get("access-control-allow-origin"),
    null,
    "unknown origin gets no allow header",
  );
  assertEquals(other.status, 200, "the request itself is still answered");
});

Deno.test("handler: OPTIONS preflight returns 204 with the allowed methods and headers", async () => {
  const handler = createHandler(await configuredEnv());
  const response = await handler(
    new Request("https://functions.test/", {
      method: "OPTIONS",
      headers: { origin: "http://localhost:5173" },
    }),
  );
  assertEquals(response.status, 204, "preflight status");
  assertEquals(
    response.headers.get("access-control-allow-methods"),
    "POST, OPTIONS",
    "methods",
  );
  assertEquals(
    response.headers.get("access-control-allow-headers"),
    "authorization, apikey, content-type, x-client-info",
    "headers",
  );
});

Deno.test("handler: non-POST returns 405 with Allow", async () => {
  const handler = createHandler(await configuredEnv());
  for (const method of ["GET", "PUT", "DELETE"]) {
    const response = await handler(
      new Request("https://functions.test/", { method }),
    );
    assertEquals(response.status, 405, `${method} status`);
    assertEquals(
      response.headers.get("allow"),
      "POST, OPTIONS",
      `${method} allow`,
    );
    assertEquals(
      (await response.json()).error,
      "method not allowed",
      `${method} body`,
    );
  }
});

Deno.test('handler: missing or malformed secrets return 500 "not configured" without detail', async () => {
  const missing = createHandler(() => undefined);
  const response = await missing(post(await validBody(2)));
  assertEquals(response.status, 500, "missing secrets status");
  assertEquals(
    await response.json(),
    { error: "not configured" },
    "missing secrets body",
  );

  const good = await configuredEnv();
  const shortSecret = createHandler((
    name,
  ) => (name === "TIENLEN_DEAL_SECRET" ? b64std(randomBytes(16)) : good(name)));
  const badSecret = await shortSecret(post(await validBody(2)));
  assertEquals(badSecret.status, 500, "short secret status");
  assertEquals(
    await badSecret.json(),
    { error: "not configured" },
    "short secret body",
  );
});

Deno.test("handler: invalid requests return 400 with a fixed error and never echo input", async () => {
  const handler = createHandler(await configuredEnv());
  const base = await validBody(4, 0);
  const roster = base.roster as { playerId: string; publicKey: unknown }[];
  const nonces = base.nonces as string[];
  const cases: [string, unknown, string][] = [
    ["nonce of 31 bytes", {
      ...base,
      nonces: [b64urlEncode(randomBytes(31)), ...nonces.slice(1)],
    }, "invalid nonces"],
    [
      "nonce count differs from seats",
      { ...base, nonces: nonces.slice(1) },
      "invalid nonces",
    ],
    ["duplicate playerIds", {
      ...base,
      roster: [
        roster[0],
        { ...roster[1], playerId: roster[0].playerId },
        roster[2],
        roster[3],
      ],
    }, "invalid roster"],
    ["bad public key", {
      ...base,
      roster: [
        { ...roster[0], publicKey: "not-a-key" },
        roster[1],
        roster[2],
        roster[3],
      ],
    }, "invalid publicKey"],
    ["seat out of range (4 of 4)", { ...base, seat: 4 }, "invalid seat"],
    ["seat negative", { ...base, seat: -1 }, "invalid seat"],
    ["seat not integer", { ...base, seat: 1.5 }, "invalid seat"],
    ["five players", {
      ...base,
      roster: [...roster, { playerId: "p4", publicKey: roster[0].publicKey }],
      nonces: [...nonces, nonces[0]],
    }, "invalid roster"],
    ["one player", {
      ...base,
      roster: roster.slice(0, 1),
      nonces: nonces.slice(0, 1),
    }, "invalid roster"],
    ["gameId too long", { ...base, gameId: "x".repeat(65) }, "invalid gameId"],
    ["gameId with separator", { ...base, gameId: "room|1" }, "invalid gameId"],
    ["extra top-level key", { ...base, extra: true }, "invalid request body"],
    [
      "missing seat",
      (({ seat: _seat, ...rest }) => rest)(base),
      "invalid request body",
    ],
    ["playerId with separator", {
      ...base,
      roster: [
        { ...roster[0], playerId: "a|b" },
        roster[1],
        roster[2],
        roster[3],
      ],
    }, "invalid roster"],
  ];
  for (const [label, body, error] of cases) {
    const response = await handler(post(body));
    assertEquals(response.status, 400, `${label} status`);
    assertEquals(await response.json(), { error }, `${label} body`);
  }

  const invalidJson = await handler(
    post(null, "http://localhost:4321", "{not json"),
  );
  assertEquals(invalidJson.status, 400, "invalid JSON status");
  assertEquals(
    await invalidJson.json(),
    { error: "invalid JSON" },
    "invalid JSON body",
  );
});

Deno.test("handler: a body over 8 KB is rejected with 400 before parsing", async () => {
  const handler = createHandler(await configuredEnv());
  const oversized = '{"pad":"' + "x".repeat(MAX_BODY_BYTES) + '"}';
  const response = await handler(
    post(null, "http://localhost:4321", oversized),
  );
  assertEquals(response.status, 400, "oversized status");
  assertEquals(
    await response.json(),
    { error: "body too large" },
    "oversized body",
  );
});
