# Verification

- P01/P02: typecheck, lint, vitest, build. Edge Function: type-checked with Deno when available; a live call needs a key (user).
- Result (2026-11-26 13:20 +07, machine B): typecheck, lint (2 pre-existing warnings), vitest 111 tests / 24 files, build; pgTAP unchanged (220). Not run: Deno type-check and a live call of the Edge Function (no Deno, no key); the Translator API in a real Chrome; CORS against the GitHub Pages origin.
