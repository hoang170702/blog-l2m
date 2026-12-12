// HTTP layer for tienlen-deal: validation, CORS, secrets, responses. The deal itself is in deal.ts.
// The request/response protocol is documented in README.md.

import {
  b64urlDecode,
  createDealResponse,
  importPublicKey,
  importSigningKey,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type PlayerKey,
} from "./deal.ts";

export const MAX_BODY_BYTES = 8192;
// The blog on Cloudflare Pages, plus the old GitHub Pages site until it is switched off.
const SITE_ORIGINS = new Set([
  "https://blog-l2m.pages.dev",
  "https://hoang170702.github.io",
]);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const REQUEST_KEYS = ["gameId", "roster", "nonces", "seat"];
const ROSTER_ENTRY_KEYS = ["playerId", "publicKey"];

export type Env = (name: string) => string | undefined;

export interface DealConfig {
  dealSecret: Uint8Array;
  signKey: CryptoKey;
}

/** The config parsed from one pair of secret strings, kept so the signing key is imported once. */
let memo: { key: string; config: Promise<DealConfig | null> } | null = null;

/**
 * Reads the two secrets. Returns null when either is missing or malformed. The parsed config is
 * reused while both strings stay the same; a changed secret is parsed again.
 */
export function loadConfig(env: Env): Promise<DealConfig | null> {
  const secretText = env("TIENLEN_DEAL_SECRET");
  const keyText = env("TIENLEN_SIGN_KEY");
  if (!secretText || !keyText) return Promise.resolve(null);
  const key = JSON.stringify([secretText, keyText]);
  if (memo?.key !== key) {
    memo = { key, config: parseConfig(secretText, keyText) };
  }
  return memo.config;
}

async function parseConfig(
  secretText: string,
  keyText: string,
): Promise<DealConfig | null> {
  try {
    const dealSecret = Uint8Array.from(
      atob(secretText),
      (char) => char.charCodeAt(0),
    );
    if (dealSecret.length !== 32) return null;
    const jwk = JSON.parse(keyText) as JsonWebKey;
    if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.d !== "string") {
      return null;
    }
    return { dealSecret, signKey: await importSigningKey(jwk) };
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  record: Record<string, unknown>,
  keys: string[],
): boolean {
  const actual = Object.keys(record);
  return actual.length === keys.length && keys.every((key) => key in record);
}

type Parsed = {
  ok: true;
  request: {
    gameId: string;
    roster: PlayerKey[];
    nonces: Uint8Array[];
    seat: number;
  };
} | { ok: false; error: string };

/** Validates the request. Error strings are fixed and never echo input or internals. */
export async function parseRequest(body: unknown): Promise<Parsed> {
  const fail = (error: string): Parsed => ({ ok: false, error });
  if (!isRecord(body) || !hasExactKeys(body, REQUEST_KEYS)) {
    return fail("invalid request body");
  }

  const { gameId, roster, nonces, seat } = body;
  if (typeof gameId !== "string" || !ID_PATTERN.test(gameId)) {
    return fail("invalid gameId");
  }

  if (
    !Array.isArray(roster) || roster.length < MIN_PLAYERS ||
    roster.length > MAX_PLAYERS
  ) return fail("invalid roster");
  const playerIds = new Set<string>();
  const players: PlayerKey[] = [];
  for (const entry of roster) {
    if (!isRecord(entry) || !hasExactKeys(entry, ROSTER_ENTRY_KEYS)) {
      return fail("invalid roster");
    }
    const playerId = entry.playerId;
    if (
      typeof playerId !== "string" || !ID_PATTERN.test(playerId) ||
      playerIds.has(playerId)
    ) return fail("invalid roster");
    playerIds.add(playerId);
    try {
      const { raw, key } = await importPublicKey(entry.publicKey);
      players.push({ playerId, publicKey: raw, key });
    } catch {
      return fail("invalid publicKey");
    }
  }

  if (!Array.isArray(nonces) || nonces.length !== roster.length) {
    return fail("invalid nonces");
  }
  const nonceBytes: Uint8Array[] = [];
  for (const nonce of nonces) {
    if (typeof nonce !== "string" || !NONCE_PATTERN.test(nonce)) {
      return fail("invalid nonces");
    }
    const bytes = b64urlDecode(nonce);
    if (bytes.length !== 32) return fail("invalid nonces");
    nonceBytes.push(bytes);
  }

  if (
    typeof seat !== "number" || !Number.isInteger(seat) || seat < 0 ||
    seat >= roster.length
  ) return fail("invalid seat");

  return {
    ok: true,
    request: { gameId, roster: players, nonces: nonceBytes, seat },
  };
}

/** Reads the body up to MAX_BODY_BYTES. Returns null when it is larger. */
async function readBounded(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  if (SITE_ORIGINS.has(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) {
    return origin;
  }
  return null;
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
  };
  const allowed = allowedOrigin(origin);
  if (allowed) headers["Access-Control-Allow-Origin"] = allowed;
  return headers;
}

function json(
  body: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function createHandler(
  env: Env,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const cors = corsHeaders(request.headers.get("origin"));
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return json({ error: "method not allowed" }, 405, {
        ...cors,
        Allow: "POST, OPTIONS",
      });
    }

    const config = await loadConfig(env);
    if (!config) return json({ error: "not configured" }, 500, cors);

    const text = await readBounded(request);
    if (text === null) return json({ error: "body too large" }, 400, cors);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "invalid JSON" }, 400, cors);
    }

    const parsed = await parseRequest(body);
    if (!parsed.ok) return json({ error: parsed.error }, 400, cors);

    try {
      const result = await createDealResponse(
        parsed.request,
        config.dealSecret,
        config.signKey,
      );
      return json(result, 200, cors);
    } catch (error) {
      console.error("tienlen-deal failed:", error);
      return json({ error: "internal error" }, 500, cors);
    }
  };
}
