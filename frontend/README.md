# Blog frontend

Vite + React + TypeScript single-page app. Public pages: post list, category/tag/search filters, author pages (`/u/:id`), post detail with Markdown, reading time, table of contents (h2/h3), view and like counts, related posts, comments with one level of replies, and a report button on posts and comments. Signed-in area (`/dashboard`, `/write`): own posts with per-post views and likes, Markdown editor with image upload, scheduled publishing and a local autosave every few seconds, comments on own posts, profile (name, avatar URL). The author or an admin can delete a post from its page or from the post list. Admins also get categories, tags, the report queue (`/dashboard/reports`) and members (`/dashboard/members`, suspend or restore an account).

The app talks directly to Supabase (Postgres with row-level security, Auth, Storage); there is no backend server.

```bash
npx supabase start              # at the repository root; needs Docker
cp .env.example .env.local      # then paste the anon key from `npx supabase status`
npm ci
npm run dev                     # http://localhost:5173 (local admin: see supabase/seed.sql)
```

A post's only image is its cover: the browser center-crops it to 16:9 (at most 1600x900, WebP or JPEG; GIF kept as-is) before upload to the `post-images` bucket, and the old file is deleted when a cover is replaced, removed or its post is deleted. Search folds the query with `src/lib/fold.ts`, which must stay identical to `private.fold_vi()` in the database. Production builds add a CSP meta tag (Supabase URL from `VITE_SUPABASE_URL`) and write `dist/_headers` with the same CSP plus `frame-ancestors` for Cloudflare Pages, which serves `index.html` for deep links because there is no top-level `404.html`.

## RSS and sitemap

Cloudflare Pages serves only static files here, so the feed and sitemap come from the `feed` Edge Function (`supabase/functions/feed`): `<VITE_SUPABASE_URL>/functions/v1/feed/rss.xml` and `…/sitemap.xml`. The production build links the feed in `index.html` and writes `dist/robots.txt` with the sitemap URL. Per environment:

```bash
npx supabase secrets set SITE_URL=https://<domain> --project-ref <ref>
npx supabase functions deploy feed --no-verify-jwt --project-ref <ref>
```

Locally, `npx supabase functions serve` serves it with `SITE_URL` from `supabase/config.toml`.

| Script | Purpose |
| --- | --- |
| `npm run lint` | oxlint + Prettier check |
| `npm test` | Vitest + Testing Library + MSW |
| `npm run build` | Type-check and production build to `dist/` |

The production image (`Dockerfile`) serves `dist/` with Nginx (`nginx/default.conf`), proxies `/api/` to the `backend` container and serves uploaded files from `/usr/share/nginx/uploads`. It listens on plain HTTP; TLS is terminated by the edge proxy.

Build uses TypeScript 7 (native binary), which needs a glibc image (`node:22-slim`), not Alpine.

Theme: the colors in `src/index.css` are CSS variables on `:root` (light) and `[data-theme='dark']`; `src/lib/theme.ts` sets `data-theme` from `localStorage.theme` or the system preference, and the `dark:` Tailwind variant follows that attribute. Status colors (`danger`, `warning`, `success`, `on-primary`) are tokens too; do not use Tailwind palette classes (`red-600`, `amber-50`) for them.

Interface language: `src/lib/i18n.ts` keeps an English dictionary keyed by the **Vietnamese source string**; components call `const { t, lang } = useLang()` and write `t('Viết bài')` or `t('{n} lượt xem', { n })`. An unknown key returns the Vietnamese text, so the default interface can never break. Add a string: write it in Vietnamese in the JSX, add the same key to `en` in `i18n.ts` (the test checks placeholders match). Covered: header, home, post page, comments, share/follow/report, pagination, 404, account menu. Not covered on purpose: dashboard, editor, chat, reader rail. `formatDate(value, lang)` picks the locale.

Content translation: `src/lib/translate.ts` (`splitMarkdown`, `translateTexts`, `translatePost`) and `src/lib/useTranslatedPost.ts`. Tiers: `Translator` API → `supabase.functions.invoke('translate')` in batches of 50 segments / 20k chars → `TranslateUnavailableError`, which the `TranslationNotice` turns into a Google Translate link. Results are cached in `sessionStorage` by SHA-1 of the text. Read-aloud keeps the Vietnamese original.

Chat: `chatApi` in `src/api/endpoints.ts` and `src/lib/chat.ts`. One realtime channel (`messages`, `postgres_changes` INSERT/DELETE) per mounted room or dock; row-level security decides which rows a subscriber receives, so the client never filters by thread for security, only for display. A live insert carries no profile join, so the row is re-fetched by id. Presence uses a second channel `room-presence` keyed by user id. Unread: private threads come from the `dm_inbox()` RPC (`read_a/read_b` marks, polled every 30 s and on every insert); the shared room uses `localStorage['chat-read-room']`. Tests mock the client with `src/test/chat.ts` (`chatApiMock`, `realtimeMock`); any test that renders the `Layout` with a signed-in user needs both, because the dock mounts there.

Reading preferences: `src/lib/readingPrefs.ts` stores `{ font, size }` in `localStorage['reading-prefs']` and applies `data-font` on `<html>` (swaps `--font-sans`) plus `--reader-size` (read by `.reader .prose-lg` and `.reader-text`). Fonts are self-hosted through `@fontsource` because the CSP has `font-src 'self'`; every `@font-face` carries a `unicode-range`, so a font downloads only when selected. To add a font: install its `@fontsource` package (needs a `vietnamese` subset), `@import` it in `src/index.css`, add a `[data-font='<id>']` block setting `--font-sans`, and add the row to `FONTS` in `readingPrefs.ts`.

## Board game page (`/games`)

The board game is the static export served at `/blog-l2m/board-game/`. The floating button (bottom-left) shows only on the blog home page (`/`), and the header icons (`GamesIcon`: caro board, playing cards and a chess knight) appear on every page; both open the game in a new tab (`components/games.tsx`, `GamesLauncher.tsx`), and the old `/games` route redirects there. The game files live in `public/blog-l2m/board-game/`, which is generated: do not edit them by hand. Refresh them from a clean checkout of the board game:

```sh
node scripts/sync-board-game.mjs --source <board-game checkout>   # run from the repository root
```

The script refuses a dirty checkout, runs `npm run export` there with `BASE_PATH` and `NEXT_PUBLIC_BASE_PATH` set to `/blog-l2m/board-game`, and copies `out/` (without `sw.js`) to `public/<base>/`, that is `public/blog-l2m/board-game/`. It also writes `VERSION.txt` with the source commit. The export uses absolute, base-prefixed URLs, so it is only correct for the base it was built for. The sync also passes `NEXT_PUBLIC_HOME_URL` to the export, so the game can link back to the blog: it defaults to the base minus its last segment (`/blog-l2m/`) and `--home <url>` overrides it; the value is printed and written to `VERSION.txt` as `home:`. Options: `--base <path>` (default `/blog-l2m/board-game`), `--home <url>`, `--skip-install`.

The blog is served from `/`, and the game files sit at the path the export was built for, so `npm run dev` and `npm run build && npx vite preview` both serve the game at `/blog-l2m/board-game/`.

## Image references

Stored images are references, not URLs: a plain value is a legacy Supabase Storage path, `r2:<key>` is an R2 object, and `gd:<id>` is a Drive file. `lib/imageRef.ts` parses them (pure, unit-tested); `postImageUrl` in `lib/supabase.ts` is the only place that builds a URL. `adminApi.upload` reads the `upload_target` setting (`currentUploadTarget`, Supabase when unreadable); for `r2` and `drive` it posts the image to `/api/images/upload` with the session token, and the server decides the tier again. See README, Image storage.
