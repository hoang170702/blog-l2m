# tienlen-deal

Stateless Supabase Edge Function that deals Tiến lên hands. It stores nothing:
the same request always gets the same deal, and each seat receives only its own
hand, encrypted to that player's public key. Every card and the manifest carry
signatures, so a player can check that a played card was genuinely dealt.

Card ids match `src/games/tienlen/rules.ts`: id = rank + 13 × suit, rank 0 = 3 …
12 = 2, suit 0 ♠ 1 ♣ 2 ♦ 3 ♥. So id 0 is 3♠, and strength = rank × 4 + suit.

Files: `deal.ts` (pure logic, Web Crypto only, runs in the browser too),
`handler.ts` (HTTP: validation, CORS, secrets), `index.ts` (`Deno.serve` entry),
`deal_test.ts`, `scripts/gen-keys.ts`.

## Protocol

### 1. Seed (computed by every client)

Each seated player has an ECDH P-256 key pair and a random 32-byte nonce. The
roster lists the players in seat order.

```
roster  = [{"playerId": "...", "publicKey": "<raw base64url>"}, ...]   // seat order
seed    = SHA-256( utf8(gameId) || utf8(canonicalJson(roster)) || nonce_seat0 || nonce_seat1 || ... )
seedHash = hex( SHA-256(seed) )
```

- `publicKey` is normalized to the raw 65-byte uncompressed point
  (`0x04 || x || y`), base64url without padding. The server also accepts a JWK
  object, but it normalizes to this form before hashing, so the seed does not
  depend on the input form.
- `canonicalJson` sorts object keys at every level, uses no whitespace, and
  keeps array order.
- `gameId` and the nonces are concatenated with no separators. Nonces are
  fixed-size, so the nonce boundaries are unambiguous. `gameId` is limited to
  `[A-Za-z0-9_-]{1,64}`, so it cannot contain the JSON characters that could
  confuse the boundary.

**Clients must recompute the seed themselves** from the roster and nonces that
the room agreed on, and reject a response whose `manifest.seedHash` differs.
Otherwise a player could send a different roster and get a self-consistent but
different deal. Commitments (for example `SHA-256(nonce)` published before the
reveal) are the room's job and are not checked by this function.

### 2. Request

`POST /functions/v1/tienlen-deal`, `Content-Type: application/json`, body limit
8192 bytes.

```json
{
  "gameId": "room-7f3a",
  "roster": [
    {
      "playerId": "p0",
      "publicKey": { "kty": "EC", "crv": "P-256", "x": "…", "y": "…" }
    },
    { "playerId": "p1", "publicKey": "BE3…65-byte raw point, base64url…" },
    {
      "playerId": "p2",
      "publicKey": { "kty": "EC", "crv": "P-256", "x": "…", "y": "…" }
    },
    {
      "playerId": "p3",
      "publicKey": { "kty": "EC", "crv": "P-256", "x": "…", "y": "…" }
    }
  ],
  "nonces": ["43-char base64url of 32 bytes", "…", "…", "…"],
  "seat": 2
}
```

Validation (all are checked, any failure → 400):

- Only the keys `gameId`, `roster`, `nonces`, `seat`.
- `gameId`: `[A-Za-z0-9_-]{1,64}`.
- `roster`: 2 to 4 entries, each with only `playerId` and `publicKey`.
  `playerId` is `[A-Za-z0-9_-]{1,64}` and unique. `publicKey` must be a valid
  P-256 point.
- `nonces`: one per seat, each exactly 32 bytes in base64url (43 characters).
- `seat`: integer in `0 .. roster.length - 1`.
- Body up to 8192 bytes, valid JSON.

### 3. Deal (deterministic)

```
dealKey = HMAC-SHA256(TIENLEN_DEAL_SECRET, seed)
block_i = HMAC-SHA256(dealKey, uint32_be(i))          // counter mode, i = 0, 1, …
draw    = next big-endian uint32 from the blocks; accept if draw < floor(2^32 / range) × range, return draw mod range (rejection sampling)
deck    = [0 … 51]; Fisher-Yates from i = 51 down to 1, j = draw(i + 1)
hand[seat] = sortCards( deck[13·seat … 13·seat + 12] )   // ascending by strength
```

- 4 players: all 52 cards are dealt. 2 or 3 players: 13 cards each from the
  front of the deck, the rest stay undealt, the same as `rules.ts`.
- `threeSpadesSeat` = the seat holding 3♠ (card 0), or `null` when 3♠ is undealt
  (2 or 3 players).
- `starterSeat` = `threeSpadesSeat`, or 0 when it is `null` (the same fallback
  as `rules.ts`).

`rules.ts` also has instant wins at deal (four 2s, six pairs, and so on). This
function does not evaluate them; the game client does so from the hands.

### 4. Response (200)

```json
{
  "hand": {
    "epk": "…65-byte ephemeral point, base64url…",
    "iv": "…12 bytes…",
    "ct": "…"
  },
  "manifest": {
    "gameId": "room-7f3a",
    "seedHash": "9c1e…64 hex chars…",
    "playerIds": ["p0", "p1", "p2", "p3"],
    "handCounts": [13, 13, 13, 13],
    "threeSpadesSeat": 0,
    "starterSeat": 0
  },
  "manifestSig": "…64-byte ECDSA P1363 signature, base64url…"
}
```

Only the requested seat's hand is returned. Other hands never leave the
function.

**Hand encryption (ECIES):** an ephemeral ECDH P-256 key pair is generated per
response. `shared = ECDH(ephemeralPriv, roster[seat].publicKey)`,
`aesKey = HKDF-SHA256(shared, salt = empty, info = "tienlen-deal/ecies/v1", 32 bytes)`,
and `ct = AES-256-GCM(aesKey, iv, plaintext, additionalData = aad)`, with `iv`
12 random bytes.

- `aad` = utf8 of `${gameId}|${seedHash}|${playerId}`.
- `plaintext` = utf8 JSON `[{"card": <id>, "sig": "<base64url>"}, …]`, in the
  hand's order (ascending strength).
- Each `sig` = ECDSA P-256 SHA-256 signature by the server signing key over utf8
  `${gameId}|${seedHash}|${playerId}|${card}`.

**Manifest signature:** `manifestSig` = ECDSA P-256 SHA-256 signature over utf8
`canonicalJson(manifest)`.

ECDSA signatures are randomized, so the bytes differ between calls. The deal
(manifest and hands) is identical.

### 5. Client verification

1. Recompute the seed and `seedHash` from the room's roster and nonces. Reject
   if they differ.
2. Verify `manifestSig` over `canonicalJson(manifest)` with the public verify
   key. Check `playerIds` equals the room's seat order. Also check `starterSeat`
   = `threeSpadesSeat` (or 0 when it is `null`). If your own hand holds 3♠ (card
   0), `threeSpadesSeat` must equal your seat; if `threeSpadesSeat` is `null`,
   no hand may hold 3♠.

3. Derive the ECDH shared secret with your private key and `hand.epk`, derive
   the AES key, and decrypt with `aad`.
4. Verify each card's `sig` over
   `${gameId}|${seedHash}|${yourPlayerId}|${card}`.
5. Check the card count equals `handCounts[seat]`.

When a player plays a card, they publish its `{card, sig}`. Anyone can check
that `sig` with the public verify key over
`${gameId}|${seedHash}|${playerId}|${card}`. A valid signature proves the card
was in that player's hand from this deal. Revealing a played card does not
reveal the rest of the hand.

## Errors

| Status | Body                                                       | When                                                     |
| ------ | ---------------------------------------------------------- | -------------------------------------------------------- |
| 200    | `{hand, manifest, manifestSig}`                            | Valid request                                            |
| 204    | (empty)                                                    | `OPTIONS` preflight                                      |
| 400    | `{"error": "invalid JSON"}`                                | Body is not JSON                                         |
| 400    | `{"error": "body too large"}`                              | Body over 8192 bytes                                     |
| 400    | `{"error": "invalid request body"}`                        | Unknown or missing top-level key, or not an object       |
| 400    | `{"error": "invalid gameId"}`                              | Fails the `gameId` rule                                  |
| 400    | `{"error": "invalid roster"}`                              | Size, shape, or duplicate `playerId`                     |
| 400    | `{"error": "invalid publicKey"}`                           | Not a valid P-256 public key                             |
| 400    | `{"error": "invalid nonces"}`                              | Count or size wrong                                      |
| 400    | `{"error": "invalid seat"}`                                | Not an integer in range                                  |
| 405    | `{"error": "method not allowed"}` + `Allow: POST, OPTIONS` | Any method other than POST or OPTIONS                    |
| 500    | `{"error": "not configured"}`                              | A secret is missing or malformed                         |
| 500    | `{"error": "internal error"}`                              | Unexpected failure (details go to the function log only) |

## CORS

Allowed origins: `https://blog-l2m.pages.dev` and
`https://hoang170702.github.io` (exact), `http://localhost:<any port>`, and
`http://127.0.0.1:<any port>`. Allowed methods `POST, OPTIONS`. Allowed headers
`authorization, apikey, content-type, x-client-info`. Other origins get no
`Access-Control-Allow-Origin` header.

## Secrets

| Name                  | Format                                            |
| --------------------- | ------------------------------------------------- |
| `TIENLEN_DEAL_SECRET` | base64 of 32 random bytes (HMAC key for the deal) |
| `TIENLEN_SIGN_KEY`    | ECDSA P-256 **private** JWK as a JSON string      |

Generate both, and print the public verify JWK for clients, with:

```sh
npx --yes deno@2 run supabase/functions/tienlen-deal/scripts/gen-keys.ts
```

The script writes no files. Put the two secret lines in an env file (for example
`/tmp/tienlen-secrets.env`, deleted after use). Store the public verify JWK in
the client config, which is not secret.

## Deploy (documented only; not run)

```sh
npx supabase secrets set --env-file /tmp/tienlen-secrets.env
npx supabase functions deploy tienlen-deal
```

`supabase/config.toml` has no `[functions.tienlen-deal]` entry, so the default
`verify_jwt = true` applies. Clients send the anon key in `apikey` and
`Authorization`, as they already do for the database. Set `verify_jwt = false`
only if anonymous calls are needed; the cryptography does not depend on it.

Local serving: `npx supabase functions serve tienlen-deal --env-file <file>`.

When the dealer keys change, run these before the board-game sync and the push,
in this order: secrets, deploy, sync with the matching public verify key (blog
README, Board game).

## Tests

```sh
npx --yes deno@2 test --allow-env supabase/functions/tienlen-deal/
npx --yes deno@2 check supabase/functions/tienlen-deal/index.ts supabase/functions/tienlen-deal/deal_test.ts supabase/functions/tienlen-deal/scripts/gen-keys.ts
npx --yes deno@2 lint supabase/functions/tienlen-deal/
npx --yes deno@2 fmt --check supabase/functions/tienlen-deal/
```

## Risks and limits

- **The server knows every hand.** The deal secret lets the operator compute all
  deals. Commit-reveal stops players from predicting or steering the deal, not
  the host. Players who need a stronger guarantee should not trust the host with
  the deal.
- **Rosters are chosen by the caller.** This function cannot tell whether a
  roster belongs to a real room. The client check in step 1 is the defense.
- **No replay or rate limit here.** The function is stateless, so repeated calls
  return the same deal. Rate limiting belongs to the room layer or the platform.
- **Signing key rotation** invalidates old signatures. Clients need the new
  public verify key.
- **Strict input rules.** `gameId` and `playerId` are restricted to
  `[A-Za-z0-9_-]` so they cannot contain the `|` separator. An existing room id
  that uses other characters must be mapped first.
- **Not verified here:** deployment, real Supabase secrets, and browser interop
  of the signature and encryption formats (the smoke test ran Deno against
  Deno).
