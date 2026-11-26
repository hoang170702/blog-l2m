// On-demand machine translation for the reading mode (PLAN-20261126-translate, D3 tier 2).
//   POST /functions/v1/translate  { texts: string[], target: 'en' }  →  { texts: string[] }
// Calls Google Cloud Translation v2 with GOOGLE_TRANSLATE_KEY (a secret; never in the client).
// Nothing is stored: results live in an in-memory cache for a few minutes per isolate. Limits:
// 50 segments / 20,000 characters per call, 20 calls per 10 minutes per client address. Without
// the key the function answers 503 { error: 'not_configured' } and the client falls back to a
// Google Translate link. The JWT check stays on (default), so callers must send the anon key.

const KEY = Deno.env.get("GOOGLE_TRANSLATE_KEY") ?? "";
// SITE_URL may carry a path (GitHub Pages project site); CORS compares origins only.
const SITE_ORIGIN = (() => {
  try {
    return new URL(Deno.env.get("SITE_URL") ?? "").origin;
  } catch {
    return "";
  }
})();
const MAX_SEGMENTS = 50;
const MAX_CHARS = 20_000;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 10 * 60_000;
const CACHE_TTL_MS = 10 * 60_000;
// Defense in depth against quota burning (the anon key is public and X-Forwarded-For can be
// spoofed): at most this many characters go upstream per hour from this isolate. The real cap is
// the daily quota set on the Cloud Translation API in the Google Cloud console (README).
const GLOBAL_CHARS_PER_HOUR = 100_000;
let budgetWindowStart = 0;
let budgetUsed = 0;
const SOURCE = "vi";
const TARGETS = new Set(["en"]);

const attempts = new Map<string, number[]>();
const cache = new Map<string, { value: string; at: number }>();

function corsHeaders(origin: string | null) {
  const allowed =
    origin &&
    (origin === SITE_ORIGIN ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return {
    "Access-Control-Allow-Origin": allowed ? origin : SITE_ORIGIN || "*",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return (
    forwarded.split(",")[0]?.trim() ||
    request.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

function rateLimited(client: string, now: number) {
  const recent = (attempts.get(client) ?? []).filter(
    (at) => now - at < RATE_WINDOW_MS,
  );
  if (recent.length >= RATE_LIMIT) {
    attempts.set(client, recent);
    return true;
  }
  recent.push(now);
  attempts.set(client, recent);
  return false;
}

async function cacheKey(text: string, target: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${target}\n${text}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function translateBatch(
  texts: string[],
  target: string,
): Promise<string[]> {
  const response = await fetch(
    `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: texts,
        source: SOURCE,
        target,
        format: "text",
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`translation api ${response.status}`);
  }
  const data = (await response.json()) as {
    data?: { translations?: { translatedText: string }[] };
  };
  const translations = data.data?.translations ?? [];
  if (translations.length !== texts.length)
    throw new Error("translation api returned a short list");
  return translations.map((item) => item.translatedText);
}

Deno.serve(async (request) => {
  const headers = corsHeaders(request.headers.get("origin"));
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (request.method !== "POST")
    return json({ error: "method_not_allowed" }, 405, headers);
  if (!KEY) return json({ error: "not_configured" }, 503, headers);

  let body: { texts?: unknown; target?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_json" }, 400, headers);
  }
  const texts = Array.isArray(body.texts) ? body.texts : null;
  const target = typeof body.target === "string" ? body.target : "";
  if (
    !texts ||
    !TARGETS.has(target) ||
    texts.some((t) => typeof t !== "string")
  ) {
    return json({ error: "bad_request" }, 400, headers);
  }
  const strings = texts as string[];
  const total = strings.reduce((sum, t) => sum + t.length, 0);
  if (strings.length > MAX_SEGMENTS || total > MAX_CHARS) {
    return json(
      { error: "too_large", maxSegments: MAX_SEGMENTS, maxChars: MAX_CHARS },
      413,
      headers,
    );
  }

  const now = Date.now();
  if (rateLimited(clientAddress(request), now)) {
    return json({ error: "rate_limited" }, 429, {
      ...headers,
      "Retry-After": "600",
    });
  }
  if (now - budgetWindowStart > 60 * 60_000) {
    budgetWindowStart = now;
    budgetUsed = 0;
  }
  if (budgetUsed + total > GLOBAL_CHARS_PER_HOUR) {
    return json({ error: "rate_limited" }, 429, {
      ...headers,
      "Retry-After": "3600",
    });
  }

  // Serve what the cache has, translate the rest in one call, keep positions.
  for (const [key, entry] of cache)
    if (now - entry.at > CACHE_TTL_MS) cache.delete(key);
  const keys = await Promise.all(strings.map((t) => cacheKey(t, target)));
  const result: (string | null)[] = keys.map(
    (key) => cache.get(key)?.value ?? null,
  );
  const missing = result.flatMap((value, index) =>
    value === null && strings[index].trim() ? [index] : [],
  );
  if (missing.length) {
    let translated: string[];
    try {
      translated = await translateBatch(
        missing.map((index) => strings[index]),
        target,
      );
    } catch (error) {
      console.error(error);
      return json({ error: "upstream_failed" }, 502, headers);
    }
    budgetUsed += missing.reduce(
      (sum, index) => sum + strings[index].length,
      0,
    );
    missing.forEach((index, i) => {
      result[index] = translated[i];
      cache.set(keys[index], { value: translated[i], at: now });
    });
  }
  return json(
    { texts: result.map((value, index) => value ?? strings[index]) },
    200,
    headers,
  );
});
