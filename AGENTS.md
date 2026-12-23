# L2M Blog — Agent Guide

`CLAUDE.md` only imports this file; edit `AGENTS.md`. Versions live in `*/package.json` and lockfiles, not here. `README.md` is the operator manual (features, deployment, usage); this file is the map for an agent.

## What this is

A Vietnamese blog: Vite + React SPA on Cloudflare Pages (https://blog-l2m.pages.dev), data in Supabase (Postgres with row-level security, Auth with Google/GitHub, Storage for covers and avatars, one Edge Function for RSS/sitemap). There is no application server: the browser talks to PostgREST directly, and every rule lives in SQL (RLS policies, `security definer` RPCs, triggers). The earlier NestJS/VPS/GitLab stack is gone; git history keeps its files.

## Project map

| Path | What | Read first |
| --- | --- | --- |
| `frontend/src/App.tsx` | Route tree (public, `/login`, `/write`, `/dashboard/*`, admin pages) | — |
| `frontend/src/api/` | `client.ts` (Supabase client, `ApiError`), `endpoints.ts` (`publicApi`, `adminApi`: every query and RPC call), `types.ts` | `endpoints.ts` |
| `frontend/src/pages/` | Pages; `admin/` holds dashboard pages; `PostPage.tsx` is the richest (likes, bookmarks, follow, series, read-aloud, reading prefs, comments) | — |
| `frontend/src/components/` | Shared UI (`Layout`, `Brand`, `PostCard`, `Status`, `Markdown`, `ReadAloud`, `ReadingPrefs`, `ThemeToggle`, …); `chat/` holds the dock, panel, room and inbox | `Status.tsx` for the error/loading conventions |
| `frontend/src/lib/` | Pure helpers with unit tests (`i18n` (dictionary + `useLang`), `translate` (three translation tiers), `theme`, `readingPrefs`, `chat` (realtime subscription, presence, grouping), `speech`, `markdownText`, `fold`, `crop`, `autosave`, …) | — |
| `frontend/src/index.css` | Tailwind v4 entry: fonts, **all color tokens** (`:root`, `[data-theme='dark']`), status tokens, `.btn-*`, `.card`, `.pill`, `.meta`, reader size rules | yes, before any styling |
| `frontend/vite.config.ts` | CSP meta tag, `dist/_headers` (CSP + `frame-ancestors`), robots/RSS links | when touching hosting or external resources |
| `supabase/migrations/` | Schema, RLS, RPCs, triggers, in timestamp order; each file states its purpose at the top | the latest few before adding one |
| `supabase/tests/database/` | pgTAP suites, one per area; `functions_test.sql` holds the RPC allowlist | the suite of the area you change |
| `functions/` | Cloudflare Pages Functions (repo root, picked up by `wrangler pages deploy dist`): `api/images/upload.ts` (upload to R2 or Drive, by the setting), `img/[[path]].ts` (serves `/img/<key>` and `/img/gd/<id>`), `_middleware.ts` (403 for AI crawlers; `frontend/public/_routes.json` picks the paths it runs on), `_shared/` (AI crawler list, rules, Supabase calls, Drive client); tests in `tests/functions/` (`npm run test:functions`) | `README.md`, Image storage |
| `supabase/functions/feed/`, `supabase/functions/translate/` | RSS + sitemap; on-demand translation (Google Cloud Translation, key in a secret) | — |
| `supabase/functions/tienlen-deal/` | Stateless Edge Function that deals Tiến lên hands (commit-reveal seed, encrypted hands, signed cards); no tables | its `README.md` |
| `scripts/sync-board-game.mjs` | Builds the board game's static export for `/blog-l2m/board-game` from a clean checkout and copies it into `frontend/public/blog-l2m/board-game/` | README, Board game |
| `frontend/public/blog-l2m/board-game/` | Generated copy of the board game export (committed); do not edit by hand | — |
| `frontend/src/components/games.tsx`, `GamesLauncher.tsx` | Board game entry: the floating button (bottom-left, home page `/` only) and the header icons (every page), drawn by `GamesIcon.tsx` (caro board, cards, chess knight), open `/blog-l2m/board-game/` in a new tab; old `/games` links redirect there | — |
| `scripts/` | `test-db-embedded.mjs` (PGlite + pgTAP, no Docker), admin grant/revoke SQL, `cleanup-unused-images.mjs` | — |
| `docs/ideas.md` | Done log by date, accepted direction, backlog, known gaps | yes |
| `plans/` | Plan bundles (workflow-record v4) for the `$plan`/`$execute` skills: `2026-11-23-no1-blog-monorepo` (everything so far, tracker `PLAN-20261123-blog-monorepo`), `2026-11-25-no1-audio`, `2026-11-25-no2-reading-prefs`, `2026-11-25-no3-chat`, `2026-11-26-no1-translate` | `index.md` + `evidence.md` of the monorepo bundle for history and machine notes |

## Workflows

- Checks (CI runs the same): `frontend/`: `npm run lint && npm run typecheck && npm test && npm run build`; repository root: `npm run db:test:embedded` (pgTAP in PGlite, no Docker) or `npm run db:test` (needs `npx supabase start`); Edge Functions: `npx --yes deno@2 test --allow-env supabase/functions/`. CI also blocks the deploy when production is missing a migration (`scripts/check-migrations-applied.sh`, secret `SUPABASE_DB_URL`).
- Local stack: `npx supabase start && npx supabase db reset`, then `frontend/.env.local` from `.env.example` with the anon key of `npx supabase status`, `npm run dev`. Seed admin `admin@example.com` / `local-dev-admin-password`.
- Branching: one `feature/*` or `fix/*` branch per change, merged `--no-ff` into `main`, full check set after the merge. `main` on gitea.com (`hoang170702/blog-l2m`) is where work lands; the Cloudflare Pages deploy runs from GitHub `main` (GitHub Actions), so pushing GitHub too is part of a release.
- Release = `npx supabase db push --remote` (migrations first, always) → push `main` to GitHub → deploy workflow (`deploy-pages.yml`, Cloudflare Pages). When the Tiến lên dealer keys change, set the `tienlen-deal` secrets and `npx supabase functions deploy tienlen-deal` before the board-game sync and the push (README, Board game). To start a fresh run: `gh workflow run deploy-pages.yml -R hoang170702/blog-l2m --ref main`. A frontend that queries a column the production database does not have yet shows the error box instead of posts.
- Commits: Conventional Commits, author `hoangkktt <huyhoang11202@gmail.com>` set per command. Never commit without the user's explicit approval in the conversation (see the global rules).

## Task routing

- Schema or rule change: new file via `npx supabase migration new <name>`; add or extend the matching pgTAP suite and bump its `plan(n)`; new tables `revoke all … from anon, authenticated` then grant exactly what is needed (projects have "auto-expose" off); new RPCs: `revoke execute … from public` then grant, add to the allowlist in `functions_test.sql`; `security definer` functions set `search_path = ''`.
- New page or feature: `endpoints.ts` + `types.ts` together with the migration; pages read through `useQuery` and show `<Spinner />`, `<ErrorMessage error onRetry={refetch} />`, `<Empty>`.
- Board game update = sync from a clean board-game checkout (`scripts/sync-board-game.mjs`); never edit `frontend/public/blog-l2m/board-game/` by hand.
- Styling: tokens only (`primary`, `secondary`, `canvas`, `surface`, `ink`, `muted`, `line`, `danger`, `warning`, `success`, `on-primary`, `*-soft`). No Tailwind palette classes (`red-600`, `amber-50`): they break the dark theme. Text on a primary-colored surface is `text-on-primary`. Meta rows use the `.meta` class for the `·` separators.
- Fonts: self-hosted through `@fontsource` (CSP `font-src 'self'`), Vietnamese subset required; adding a reader font = package + `@import` + `[data-font]` block in `index.css` + row in `lib/readingPrefs.ts`.
- Dependencies: `npx npm@11 install <pkg>` inside `frontend/` (npm 10 fails on this lockfile). `npm audit --audit-level=high` must stay clean; two moderate build-time findings in `@tailwindcss/typography` are accepted.
- Docs after a change: `README.md` (features/usage), `frontend/README.md` (frontend internals), `docs/ideas.md` (Done entry + follow-ups), and the plan bundle (`evidence.md` action, `index.md` snapshot/checkpoint).

## Conventions and guardrails

- UI copy is Vietnamese; code, comments and docs are English. Public-surface strings go through `t('…')` with the Vietnamese text as the key and an `en` entry in `lib/i18n.ts`; translations of post content are never stored (plan `2026-11-26-no1-translate`, D1).
- Image references: a plain value is a Supabase path, `r2:<key>` is R2 (`/img/<key>`), `gd:<id>` is a Drive file (`/img/gd/<id>`). Build image URLs only through `postImageUrl` (`lib/supabase.ts`), never `getPublicUrl` or `/img/` by hand.
- Public writes go through RPCs with rate limits (`submit_comment`, `report_content`, `record_post_view`); never grant table inserts to `anon`.
- Chat: private threads are readable only by their two participants; do not add an admin clause to the `messages`/`dm_threads` select policies (decision D2 of the chat plan). Any test that renders `Layout` with a signed-in user must mock `chatApi` and `supabase.channel` (`src/test/chat.ts`).
- CSP (`frontend/vite.config.ts`): any new host must be added explicitly; Safari does not let an `https://` source cover `wss://`, so Realtime needs its `wss://` origin in `connect-src` (missing it crashed every page for signed-in Safari users).
- Secrets never enter the repo or chat; the anon key and Supabase URL are public by design.
- Reading preferences and theme are device-local (`localStorage`), applied in `main.tsx` before the first render.
- Known gaps and deliberate non-fixes are listed in `docs/ideas.md` (security audit leftovers, data quirks like a `#` typed into a title).

## Reviews done so far (how to repeat them)

- Security: the `security-audit` skill over the repository (2026-11-25); fixes in migration `20261125160000_notification_limits.sql` and `lib/markdownText.ts`; leftovers in `docs/ideas.md` → Community safety.
- UI/UX: the evondev `ui-ux` skill (`github.com/evondev/evondevKit`, installed under `~/.kiro/skills/ui-ux` on machine B via `~/skill/agent-skills`). Its probe (`scripts/probe.mjs`, Playwright) was run against the live site and a local build of `main` (`npx vite build --outDir /tmp/evon-site` with the production `VITE_SUPABASE_*`, served by a tiny SPA static server). Behind a TLS-intercepting proxy, wrap Playwright so contexts use `ignoreHTTPSErrors`. Findings and fixes: `docs/ideas.md` 2026-11-25 entry and plan action A040.
