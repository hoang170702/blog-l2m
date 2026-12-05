// Pure Tiến lên deal logic for the tienlen-deal Edge Function (protocol in README.md).
// Only Web Crypto and TextEncoder are used, so the same module can run in a browser to
// verify a deal. Card ids follow src/games/tienlen/rules.ts: id = rank + 13 * suit, rank 0 = 3
// ... 12 = 2, suit 0 ♠ 1 ♣ 2 ♦ 3 ♥, so id 0 is 3♠. Strength = rank * 4 + suit.

export const DECK_SIZE = 52;
export const HAND_SIZE = 13;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const THREE_OF_SPADES = 0;

const encoder = new TextEncoder();
const KEY_INFO = encoder.encode("tienlen-deal/ecies/v1");

export interface Envelope {
  epk: string;
  iv: string;
  ct: string;
}

export interface Manifest {
  gameId: string;
  seedHash: string;
  playerIds: string[];
  handCounts: number[];
  /** Seat holding 3♠ (card 0), or null when 3♠ is not dealt (2–3 players). */
  threeSpadesSeat: number | null;
  /** Who leads the first hand: threeSpadesSeat, or seat 0 when it is null (as rules.ts). */
  starterSeat: number;
}

export interface DealResponse {
  hand: Envelope;
  manifest: Manifest;
  manifestSig: string;
}

export interface PlayerKey {
  playerId: string;
  /** Normalized raw P-256 public key (65 bytes, uncompressed), base64url. */
  publicKey: string;
  key: CryptoKey;
}

export interface DealRequest {
  gameId: string;
  roster: PlayerKey[];
  nonces: Uint8Array[];
  seat: number;
}

// ---------- bytes and encoding ----------

export function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function b64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/,
    "",
  );
}

export function b64urlDecode(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new Error("invalid base64url");
  }
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** JSON with object keys sorted at every level and no whitespace. Arrays keep their order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  const members = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${members.join(",")}}`;
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", data as BufferSource),
  );
}

async function hmacSha256(
  key: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, data as BufferSource),
  );
}

// ---------- seed ----------

/** seed = SHA-256(gameId || canonicalJson(roster) || nonce_seat0 || nonce_seat1 || ...). */
export async function computeSeed(
  gameId: string,
  roster: { playerId: string; publicKey: string }[],
  nonces: Uint8Array[],
): Promise<Uint8Array> {
  const seed = await sha256(
    concat([
      encoder.encode(gameId),
      encoder.encode(canonicalJson(roster)),
      ...nonces,
    ]),
  );
  return seed;
}

export function signedCardText(
  gameId: string,
  seedHash: string,
  playerId: string,
  card: number,
): string {
  return `${gameId}|${seedHash}|${playerId}|${card}`;
}

// ---------- keys ----------

/** Accepts a JWK object or a base64url raw point and returns the normalized raw form. */
export async function importPublicKey(
  value: unknown,
): Promise<{ raw: string; key: CryptoKey }> {
  let bytes: Uint8Array;
  if (typeof value === "string") {
    bytes = b64urlDecode(value);
  } else if (
    isRecord(value) && value.kty === "EC" && value.crv === "P-256" &&
    typeof value.x === "string" && typeof value.y === "string" &&
    value.d === undefined
  ) {
    const x = b64urlDecode(value.x);
    const y = b64urlDecode(value.y);
    if (x.length !== 32 || y.length !== 32) {
      throw new Error("invalid public key");
    }
    bytes = concat([Uint8Array.of(4), x, y]);
  } else {
    throw new Error("invalid public key");
  }
  if (bytes.length !== 65 || bytes[0] !== 4) {
    throw new Error("invalid public key");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    bytes as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  return { raw: b64urlEncode(bytes), key };
}

export function importSigningKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

export function importVerifyKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
}

export async function signText(key: CryptoKey, text: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    encoder.encode(text),
  );
  return b64urlEncode(new Uint8Array(signature));
}

export async function verifyText(
  key: CryptoKey,
  text: string,
  signature: string,
): Promise<boolean> {
  let bytes: Uint8Array;
  try {
    bytes = b64urlDecode(signature);
  } catch {
    return false;
  }
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    bytes as BufferSource,
    encoder.encode(text),
  );
  return valid;
}

// ---------- deal ----------

/** Counter-mode PRNG: block i = HMAC(key, uint32_be(i)), read as big-endian uint32 words. */
export class HmacStream {
  private counter = 0;
  private buffer = new Uint8Array(0);
  private offset = 0;

  private constructor(private readonly key: CryptoKey) {}

  static async create(keyBytes: Uint8Array): Promise<HmacStream> {
    const key = await crypto.subtle.importKey(
      "raw",
      keyBytes as BufferSource,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    return new HmacStream(key);
  }

  private async refill(): Promise<void> {
    const counter = new Uint8Array(4);
    new DataView(counter.buffer).setUint32(0, this.counter++);
    this.buffer = new Uint8Array(
      await crypto.subtle.sign("HMAC", this.key, counter as BufferSource),
    );
    this.offset = 0;
  }

  async uint32(): Promise<number> {
    if (this.offset + 4 > this.buffer.length) await this.refill();
    const view = new DataView(
      this.buffer.buffer,
      this.buffer.byteOffset + this.offset,
      4,
    );
    this.offset += 4;
    return view.getUint32(0);
  }

  /** Uniform integer in [0, range) by rejection sampling, so there is no modulo bias. */
  async below(range: number): Promise<number> {
    const limit = Math.floor(0x100000000 / range) * range;
    for (;;) {
      const value = await this.uint32();
      if (value < limit) return value % range;
    }
  }
}

/** Fisher-Yates over the 52 card ids, driven by the PRNG seeded with dealKey. */
export async function shuffledDeck(dealKey: Uint8Array): Promise<number[]> {
  const stream = await HmacStream.create(dealKey);
  const deck = Array.from({ length: DECK_SIZE }, (_, index) => index);
  for (let i = DECK_SIZE - 1; i > 0; i--) {
    const j = await stream.below(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Ascending by strength (rank * 4 + suit), as rules.ts sorts hands. */
export function sortCards(cards: number[]): number[] {
  const strength = (card: number) => (card % 13) * 4 + Math.floor(card / 13);
  return [...cards].sort((a, b) => strength(a) - strength(b));
}

export interface Dealt {
  hands: number[][];
  threeSpadesSeat: number | null;
  starterSeat: number;
}

/** Deals HAND_SIZE cards to each seat from the front of the shuffled deck, as rules.ts does. */
export async function dealHands(
  dealSecret: Uint8Array,
  seed: Uint8Array,
  playerCount: number,
): Promise<Dealt> {
  if (
    !Number.isInteger(playerCount) || playerCount < MIN_PLAYERS ||
    playerCount > MAX_PLAYERS
  ) throw new Error("invalid player count");
  const dealKey = await hmacSha256(dealSecret, seed);
  const deck = await shuffledDeck(dealKey);
  const hands = Array.from(
    { length: playerCount },
    (_, seat) =>
      sortCards(deck.slice(seat * HAND_SIZE, (seat + 1) * HAND_SIZE)),
  );
  const holder = hands.findIndex((hand) => hand.includes(THREE_OF_SPADES));
  return {
    hands,
    threeSpadesSeat: holder === -1 ? null : holder,
    starterSeat: holder === -1 ? 0 : holder,
  };
}

// ---------- hand encryption (ECIES: ephemeral ECDH P-256 -> HKDF-SHA256 -> AES-256-GCM) ----------

async function deriveAesKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: publicKey },
    privateKey,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: KEY_INFO },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function sealFor(
  recipient: CryptoKey,
  plaintext: Uint8Array,
  aad: Uint8Array,
): Promise<Envelope> {
  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const epk = new Uint8Array(
    await crypto.subtle.exportKey("raw", ephemeral.publicKey),
  );
  const aesKey = await deriveAesKey(ephemeral.privateKey, recipient);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad as BufferSource },
      aesKey,
      plaintext as BufferSource,
    ),
  );
  return { epk: b64urlEncode(epk), iv: b64urlEncode(iv), ct: b64urlEncode(ct) };
}

/** Client side: opens an envelope with the recipient's private ECDH key (usage deriveBits). */
export async function openFrom(
  privateKey: CryptoKey,
  envelope: Envelope,
  aad: Uint8Array,
): Promise<Uint8Array> {
  const epkKey = await crypto.subtle.importKey(
    "raw",
    b64urlDecode(envelope.epk) as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const aesKey = await deriveAesKey(privateKey, epkKey);
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: b64urlDecode(envelope.iv) as BufferSource,
      additionalData: aad as BufferSource,
    },
    aesKey,
    b64urlDecode(envelope.ct) as BufferSource,
  );
  return new Uint8Array(plaintext);
}

// ---------- the response ----------

export async function createDealResponse(
  request: DealRequest,
  dealSecret: Uint8Array,
  signKey: CryptoKey,
): Promise<DealResponse> {
  const roster = request.roster.map(({ playerId, publicKey }) => ({
    playerId,
    publicKey,
  }));
  const seed = await computeSeed(request.gameId, roster, request.nonces);
  const seedHash = toHex(await sha256(seed));
  const { hands, threeSpadesSeat, starterSeat } = await dealHands(
    dealSecret,
    seed,
    request.roster.length,
  );
  const manifest: Manifest = {
    gameId: request.gameId,
    seedHash,
    playerIds: request.roster.map((player) => player.playerId),
    handCounts: hands.map((hand) => hand.length),
    threeSpadesSeat,
    starterSeat,
  };
  const manifestSig = await signText(signKey, canonicalJson(manifest));

  const player = request.roster[request.seat];
  const cards = await Promise.all(
    hands[request.seat].map(async (card) => ({
      card,
      sig: await signText(
        signKey,
        signedCardText(request.gameId, seedHash, player.playerId, card),
      ),
    })),
  );
  const aad = encoder.encode(
    `${request.gameId}|${seedHash}|${player.playerId}`,
  );
  const hand = await sealFor(
    player.key,
    encoder.encode(JSON.stringify(cards)),
    aad,
  );
  return { hand, manifest, manifestSig };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
