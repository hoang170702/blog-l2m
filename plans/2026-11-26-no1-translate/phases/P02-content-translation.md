# P02: Content translation (three tiers)

Status: Completed (2026-11-26 13:20 +07, machine B)
Depends on: P01
Wave: 2
Owned scope: `frontend/src/lib/translate.ts`, `frontend/src/pages/PostPage.tsx`, `frontend/src/components/TranslatedNotice.tsx`, `supabase/functions/translate/index.ts`, `supabase/config.toml`, tests
Produces: EN on a post shows a translated title, excerpt and body

## Tasks

- [x] `lib/translate.ts`: `splitMarkdown(md)` into blocks keeping code fences untouched; `translateBlocks(blocks, target)` with tiers: `window.Translator` (availability `vi→en`, `create`, `translate` per block) → `supabase.functions.invoke('translate', { body: { texts, target } })` → throw `TranslateUnavailableError`; `sessionStorage` cache keyed by SHA-1 of the text; `googleTranslateUrl(pageUrl)`.
- [x] `PostPage.tsx`: `useTranslatedPost(post, lang)` → `{ title, excerpt, content, state: 'original' | 'translating' | 'translated' | 'unavailable' }`; a thin notice above the body: "Bản dịch máy từ tiếng Việt · Xem bản gốc" / "Machine translation from Vietnamese · Show original", or the fallback link when unavailable. Read-aloud keeps reading the original Vietnamese (the device voice is Vietnamese).
- [x] Edge Function `translate` (Deno): POST `{ texts: string[], target: 'en' }`; limits 50 segments / 20,000 chars; per-IP 20 calls / 10 min (in-memory, best effort per isolate); in-memory cache 10 min by hash; calls `translation.googleapis.com/language/translate/v2` with `GOOGLE_TRANSLATE_KEY`, `source=vi`, `format=text`; 503 `{ error: 'not_configured' }` without a key; CORS for the site. `verify_jwt` default (the anon key must be sent).
- [x] Tests: `translate.test.ts` (block splitting keeps fences; tier 1 used when `Translator` exists; tier 2 called otherwise; `not_configured` → unavailable; cache hit skips calls); PostPage test with a fake `Translator` shows the English title and the notice.

## Verification

typecheck, lint, vitest, build; `deno check supabase/functions/translate/index.ts` if Deno is installed (else noted).

## Rollback or Recovery

Revert the merge; the Edge Function is only deployed by hand (`npx supabase functions deploy translate`).

## Execution Notes

- Commits cdec242, refactor to `lib/useTranslatedPost.ts`, 0c49e9d (hourly budget). `PostPage` split into a loader and `LoadedPost` so the translation hook runs after the post exists. Tier-2 requests are batched client-side to the function limits. Deno is not installed on machine B: the function is reviewed by eye and formatted with Prettier, not type-checked; deploy and a live call need machine A / the user. `translate.test.ts` 6 tests; App test: switching to EN with a fake `Translator` shows the English title and the notice, `Show original` returns to Vietnamese.
