# L2M Blog

A multi-author Vietnamese blog: a static React single-page app that talks directly to Supabase (PostgreSQL with row-level security, Auth, Storage, Edge Functions). There is no application server: every access rule lives in the database.

## Features

**Readers**
- Home page with one column of posts, category, tag and author pages (`/u/:id`), pagination.
- Search over title, excerpt and content that ignores case and Vietnamese accents ("lap trinh" finds "Lập trình").
- Post page: Markdown (sanitized, code highlighting), 16:9 cover, reading time, table of contents for h2/h3, view and like counts, related posts (same category or tag).
- Comments without an account, shown immediately, with one level of replies; a report button on posts and comments. Banned words are replaced by `*` in the database; such a comment carries a warning line with a partial address of the commenter (`113.161.*.*`). The full address and user agent are personal data: they stay in the `private` schema and are shown only to admins and the post's author.
- Signed-in readers bookmark posts (`/dashboard/saved`), follow authors (`/following` lists their posts) and get in-app notifications (a comment or like on their post, a new post by an author they follow).
- Series: posts grouped in order, with previous/next links and a `/series/:slug` page.
- Share buttons (copy link, Facebook, the device's share sheet), light and dark theme (header toggle, follows the system by default).
- "Nghe bài viết": the browser reads the post with the device's own voice (Web Speech API; Vietnamese voice when the device has one, otherwise its default voice with a note). A "Giọng" picker lists every voice the device offers (Vietnamese first; free, but voices the browser marks as online, such as Edge "… Online (Natural)" or Chrome "Google …", are synthesized on the browser vendor's servers) and remembers the choice in `localStorage`; "Tự động" keeps the Vietnamese-or-default behavior. A "Đoạn x/N" slider shows the paragraph being read (with its opening words) and jumps to any paragraph; changing the rate or voice mid-reading continues from the current paragraph. Consecutive paragraphs are spoken as one utterance of up to about 800 characters (200 for Chrome's "Google …" voices, which stop after about 15 seconds), because starting each utterance costs seconds with online voices. Quality and the list itself depend on the device and browser.
- "Cỡ chữ & font": text size (four steps for the post body and comments) and font (Plus Jakarta Sans default, Be Vietnam Pro, Lora, system font), remembered on the device in `localStorage`. The default is the unchanged look.
- Both controls sit in a floating rail on the right edge of a post (🎧 and Aa); each opens its panel to the left, and closing the panel keeps the speech playing.
- English reading mode: an EN/VI switch in the header. Vietnamese is the only stored language; in EN the public interface comes from a dictionary in the code and a post's title, excerpt and body are machine-translated **on demand, never stored**: on the device when the browser has the Translator API (Chrome 138+), else through the `translate` Edge Function (Google Cloud Translation, free up to 500k characters a month), else a link to Google Translate. Code blocks, comments and chat stay as written.
- Member chat: signed-in members get a floating 💬 button (and `/chat`) with one shared room and private 1-1 threads, live through Supabase Realtime, with "n online" presence. Messages go through the profanity mask and a 20-per-minute limit; the room keeps 90 days. A member can block another member (no thread, no messages from them). Admins may delete room messages but **cannot read private threads**; suspension removes chat entirely. Guests see nothing.
- RSS feed and `sitemap.xml`.
- Board game (floating button and header icon showing a caro board, cards and a chess knight): Caro and Tiến lên from the separate board-game project, opened in a new tab. Local play needs nothing. Online rooms run in the creator's browser over Supabase Realtime; friends join with the room link, which carries the room code and the host's key fingerprint. Tiến lên online keeps hands secret through the `tienlen-deal` Edge Function. A room ends when its host leaves, and a reload loses your seat (see Board game, below).

**Authors** (sign in with Google or GitHub; the first sign-in creates the account)
- Markdown editor with toolbar, shortcuts, live preview and one cover image per post (cropped to 16:9 in the browser).
- Publish now, save a draft, or schedule publishing for a later time.
- The editor autosaves to the browser every few seconds and offers the copy back after a crash or an expired session.
- Dashboard: own posts with views, likes and comment counts plus totals, comments on own posts (hide, show again, delete; "Xem IP" shows the commenter's address and device), notifications, saved posts, profile (display name, avatar URL).
- Only the author edits a post; the author or an admin deletes it (from the post page or the post list).

**Admins**
- Categories and tags.
- Every post and comment.
- Report queue (`/dashboard/reports`): hide (a hidden post stays visible only to its author, with a banner, and to admins) or delete the reported content, mark the report resolved or dismissed.
- Moderation (`/dashboard/moderation`): banned-word list and blocked addresses; "Chặn IP" under a comment blocks that address from commenting.
- Members (`/dashboard/members`): search by name or email, suspend or restore an account. A suspended member can still read and sign in but cannot write, upload, like or edit their profile.

**Abuse limits** (enforced in the database): 3 comments a minute and 5 reports per 10 minutes per client address, 10 new posts and 30 image uploads per hour per author, views counted once per address, post and hour, 2 MiB images (WebP, JPEG, PNG, GIF), blocked addresses refused in `submit_comment`.

## Architecture

```mermaid
flowchart LR
  reader([Browser]) -->|HTML, JS| host[Static hosting<br/>frontend/dist]
  reader -->|supabase-js: REST, Auth, Storage<br/>anon key + user JWT| api
  crawler([Feed reader / crawler]) -->|rss.xml, sitemap.xml| feed

  subgraph supabase[Supabase project]
    api[Data API<br/>PostgREST] --> db[(PostgreSQL<br/>RLS + RPCs)]
    auth[Auth<br/>Google, GitHub OAuth] --> db
    storage[Storage<br/>post-images bucket] --> db
    feed[Edge Function<br/>feed] -->|anon key| api
  end
  reader --> auth
  reader --> storage
```

- **Frontend** (`frontend/`): Vite + React + TypeScript, TanStack Query, Tailwind. `src/api/endpoints.ts` is the only data layer; it shapes queries and maps rows but never decides access. Production builds add a strict CSP (meta tag, plus a header with `frame-ancestors` through `dist/_headers`), the RSS `<link>` and `robots.txt`.
- **Database** (`supabase/migrations/`): tables `posts`, `categories`, `tags`, `post_tags`, `comments`, `profiles`, `post_stats`, `post_likes`, `reports`, `bookmarks`, `follows`, `series`, `notifications`, `banned_words`. Row-level security decides who reads and writes what: visitors read published posts whose publish time has passed and that no admin hid (`private.is_live()`); members write only their own posts, tags and images; post authors moderate comments on their posts; admins (`private.site_admins`) manage everything. Guest-facing writes go through `security definer` RPCs with validation and rate limits (`submit_comment`, `report_content`, `record_post_view`); admin RPCs (`admin_list_users`, `admin_set_suspended`, `admin_set_hidden`, `admin_block_client`, ...) check the caller first. Notifications are written by triggers. The `private` schema (admin registry, suspensions, rate-limit counters, commenter addresses, blocked addresses) is not exposed through the API.
- **Storage**: public `post-images` bucket; each member writes only inside a folder named after their user id. Replaced or orphaned covers are deleted by the client when a post is saved or deleted.
- **Edge Function** `feed` (`supabase/functions/feed`): serves `rss.xml` and `sitemap.xml` from published posts, with no JWT required.

## Repository layout

| Path | Contents |
| --- | --- |
| `frontend/` | The SPA (`src/pages`, `src/components`, `src/api`, `src/lib`), Vitest tests |
| `supabase/migrations/` | Schema, RLS, RPCs, in order |
| `supabase/tests/database/` | pgTAP tests for access rules and functions |
| `supabase/functions/feed/` | RSS and sitemap Edge Function |
| `frontend/src/components/chat/` | Chat dock, panel, room, inbox (Supabase Realtime) |
| `supabase/config.toml`, `supabase/seed.sql` | Local Supabase stack and local-only seed data |
| `scripts/` | Operator SQL (grant or revoke admin), embedded database test runner |
| `docs/` | Product ideas backlog |

## Local development

Requirements: Node.js 22+, Docker (for the local Supabase stack).

```bash
npm ci                          # Supabase CLI and database test tools
npx supabase start              # local Supabase: API on http://127.0.0.1:54321, Studio on :54323
npx supabase db reset           # apply migrations and supabase/seed.sql

cd frontend
cp .env.example .env.local      # then paste the anon key printed by: npx supabase status
npm ci
npm run dev                     # http://localhost:5173
```

Sign in at `/login` with the seeded admin `admin@example.com` / `local-dev-admin-password` (local only). Google and GitHub sign-in need OAuth apps: copy `supabase/.env.example` to `supabase/.env`, fill in the client IDs and secrets, then restart the stack. To try the feed locally, run `npx supabase functions serve` and open `http://127.0.0.1:54321/functions/v1/feed/rss.xml`.

Schema changes go in a new file under `supabase/migrations/` (`npx supabase migration new <name>`); never edit a migration that has been applied to a shared environment.

## Usage guide

1. **Read**: open the home page, filter by category or tag, or search. On a post, use the table of contents, like it (signed in), comment or reply without an account, or report it.
2. **Write**: sign in with Google or GitHub and click **Viết bài**. Write Markdown, drop or paste an image to set the cover, pick a category and tags. **Đăng bài** publishes now; filling **Hẹn giờ đăng** publishes later; **Lưu nháp** keeps it private. Leaving with unsaved changes asks first, and an autosaved copy is offered when you come back.
3. **Manage**: `/dashboard` shows your posts (with views and likes), the comments on them and your profile. Edit or delete a post from the list or from its page.
4. **Administer**: an admin is granted once per environment (Deployment, step 6). Admins see **Quản trị** in the dashboard menu: categories, tags, reports and members.
5. **Chat**: signed in, press the 💬 button bottom-right (or open `/chat`). **Chung** is the shared room; **Riêng** lists your private threads and a name search to start one. Enter sends, Shift+Enter adds a line. Hover a message of yours to delete it. In a private thread, **Chặn** stops that member from messaging you.

## Checks

| Check | Command | Where |
| --- | --- | --- |
| Lint (oxlint + Prettier) | `npm run lint` | `frontend/` |
| Types | `npm run typecheck` | `frontend/` |
| Unit and component tests | `npm test` | `frontend/` |
| Build | `npm run build` | `frontend/` |
| Database tests without Docker (PGlite) | `npm run db:test:embedded` | repository root |
| Database tests on the local stack | `npm run db:test` | repository root |

## Deployment

Production runs on Cloudflare Pages plus one Supabase project. Current values:

| Setting | Value |
| --- | --- |
| Site | https://blog-l2m.pages.dev/ |
| Supabase project ref | `rguionpzijghrxnkcqoz` |
| Supabase API URL | `https://rguionpzijghrxnkcqoz.supabase.co` |
| OAuth callback (GitHub, Google) | `https://rguionpzijghrxnkcqoz.supabase.co/auth/v1/callback` |
| RSS / sitemap | `https://rguionpzijghrxnkcqoz.supabase.co/functions/v1/feed/rss.xml`, `…/sitemap.xml` |

For another environment, replace `<ref>` (Supabase project ref) and `<site>` (public URL with a trailing slash, for example `https://<project>.pages.dev/`) below. Secrets (database password, service key, OAuth client secrets) never go in the repository or in chat: they are typed into the Supabase Dashboard or the CLI prompt. Only `*.example` files are committed.

### 1. Supabase project and database

1. Create the project at https://supabase.com/dashboard (region close to readers, for example Singapore; it cannot be changed later) and keep the database password.
2. From the repository root:

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>     # asks for the database password
   npx supabase db push --remote             # applies supabase/migrations; never run seed.sql there
   ```

   Projects created with "auto-expose new tables" off grant nothing to the API roles, so every migration that creates a table must grant its privileges explicitly (see `20261124120000_explicit_api_grants.sql`).
3. RSS and sitemap:

   ```bash
   npx supabase secrets set SITE_URL=<site without the trailing slash> --remote=<ref>
   npx supabase functions deploy feed --no-verify-jwt --remote=<ref>
   ```

Always apply migrations before pushing a frontend that needs them.

### 2. Auth URLs

Open `https://supabase.com/dashboard/project/<ref>/auth/url-configuration`:
- **Site URL**: `<site>`
- **Redirect URLs**: add `<site>auth/callback`

### 3. GitHub sign-in

1. Create an OAuth App at https://github.com/settings/applications/new (one app per environment, because GitHub allows one callback URL):
   - Homepage URL: `<site>`
   - Authorization callback URL: `https://<ref>.supabase.co/auth/v1/callback`
2. Copy the Client ID, generate a client secret.
3. In `https://supabase.com/dashboard/project/<ref>/auth/providers`, enable **GitHub** and paste both values.

### 4. Google sign-in

1. Pick or create a Google Cloud project: https://console.cloud.google.com/projectcreate
2. Consent screen (https://console.cloud.google.com/auth/branding): app name `L2M Blog`, support and developer email, audience **External**, authorized domains: the site's host (for example `blog-l2m.pages.dev`) and `<ref>.supabase.co`.
3. Audience (https://console.cloud.google.com/auth/audience): **Publish app** so any Google account can sign in; in testing mode only the listed test users can.
4. Scopes (https://console.cloud.google.com/auth/scopes): only `openid`, `userinfo.email`, `userinfo.profile` (no verification needed).
5. Client (https://console.cloud.google.com/auth/clients/create): type **Web application**,
   - Authorized JavaScript origins: the site's origin without a path (`https://blog-l2m.pages.dev`)
   - Authorized redirect URIs: `https://<ref>.supabase.co/auth/v1/callback`
6. In `https://supabase.com/dashboard/project/<ref>/auth/providers`, enable **Google** and paste the Client ID and secret. Google can take a few minutes to accept a new redirect URI (`redirect_uri_mismatch` meanwhile).

### 5. Cloudflare Pages

`.github/workflows/deploy-pages.yml` runs, on every push to `main`: frontend lint, typecheck, tests and build; the database suites (`npm run db:test:embedded`); the Edge Function tests (`deno test`); and a check that production has every migration in `supabase/migrations` (`scripts/check-migrations-applied.sh`). The deploy runs only when all of them pass, then publishes `frontend/dist` to the Cloudflare Pages project `blog-l2m` with `wrangler pages deploy`.

1. In Cloudflare (free plan): **Workers & Pages → Create → Pages**, project name `blog-l2m`, production branch `main` (upload, not Git integration: GitHub Actions deploys). Then **My Profile → API Tokens → Create Token** with the permission **Account → Cloudflare Pages → Edit**, and note the **Account ID**.
2. **Settings → Secrets and variables → Actions → Variables**: `VITE_SUPABASE_URL` (`https://<ref>.supabase.co`) and `VITE_SUPABASE_ANON_KEY` (the project's public anon key: `npx supabase projects api-keys --project-ref <ref>`, row `anon`). Never use the `service_role` or secret key here.
3. **Settings → Secrets and variables → Actions → Secrets**: `SUPABASE_DB_URL`, a connection string to production that can read the migration list. Without it the migration check is skipped with a warning. Use a read-only role rather than the `postgres` password; in the SQL editor:

   ```sql
   create role ci_migrations_reader with login password '<long random password>';
   grant usage on schema supabase_migrations to ci_migrations_reader;
   grant select on supabase_migrations.schema_migrations to ci_migrations_reader;
   ```

   Then take the **session pooler** string from **Connect** in the dashboard (port 5432) and replace the user with `ci_migrations_reader.<ref>` and the password with the one above.
4. **Settings → Secrets and variables → Actions → Secrets**: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The deploy job fails with a message naming them while either is missing.
5. Push to `main` (or run the workflow by hand from the Actions tab).

The build has no top-level `404.html`, so Cloudflare Pages answers deep links with `index.html` and status 200; `robots.txt` sits at the site root. `dist/_headers` sends the CSP with `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`; the board game under `/blog-l2m/board-game/` gets the framing header but no CSP (its pages use inline scripts). `public/_redirects` sends the game's home link `/blog-l2m/` to `/`. Any other static host works too: build with the two `VITE_SUPABASE_*` variables (and `VITE_BASE_PATH` when served under a path), publish `frontend/dist`, and set up its own SPA fallback and headers.

### 6. Translation (optional)

The EN mode works without any setup (device translation in Chrome, a Google Translate link elsewhere). To translate in every browser:

1. In the Google Cloud project used for sign-in, enable the **Cloud Translation API** and create an API key restricted to that API (Credentials → Create credentials → API key → Restrict key). Billing must be enabled on the project; the first 500,000 characters a month are free.
2. ```bash
   npx supabase secrets set GOOGLE_TRANSLATE_KEY=<key> --remote=<ref>
   npx supabase functions deploy translate --remote=<ref>
   ```
   (`SITE_URL` from step 1 is reused for CORS.) The function limits each address to 20 calls per 10 minutes, caps upstream traffic at 100,000 characters per hour, and caches results in memory for a few minutes; nothing is written to the database.
3. The anon key is public, so anyone can call the function: **set a daily quota** on the Cloud Translation API (APIs & Services → Cloud Translation API → Quotas, e.g. 200,000 characters/day) so a flood can never cost more than that.

### 7. First admin

1. Sign in once on `<site>login` with GitHub or Google (this creates the account).
2. In the SQL editor (`https://supabase.com/dashboard/project/<ref>/sql/new`) run, with that account's email:

   ```sql
   insert into private.site_admins (user_id)
   select id from auth.users where lower(email) = lower('you@example.com')
   on conflict (user_id) do nothing;
   ```

   (or `psql "$DIRECT_URL" -v "email=you@example.com" -f scripts/bootstrap-site-admin.sql`). Sign out and in again; the dashboard menu then shows **Quản trị**. Revoke with `scripts/revoke-site-admin.sql`.

## Board game

The board game is a separate project (`https://gitea.com/hoang170702/board-game`, Next.js). Its static export is copied into the blog by a script, built for the path `/blog-l2m/board-game` (kept from the GitHub Pages days; the game links back to `/blog-l2m/`, which redirects to the blog root). The copy in `frontend/public/blog-l2m/board-game/` is generated and committed: never edit it by hand. Update it from a clean checkout of the game:

```bash
node scripts/sync-board-game.mjs --source <board-game checkout>   # --base defaults to /blog-l2m/board-game
```

The sync needs these in the environment, so online play works in the copy:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the same public values as the blog |
| `NEXT_PUBLIC_TIENLEN_DEAL_VERIFY_KEY` | the public ECDSA JWK of the dealer (printed by `gen-keys.ts`, see `supabase/functions/tienlen-deal/README.md`) |

Local play (Caro, Tiến lên against bots or on one screen) needs none of them. Caro online needs only the Supabase pair.

**Release order when the dealer changes** (new or rotated keys): the function must already run with the matching keys before clients are built against its public key.

1. Set the secrets (`TIENLEN_DEAL_SECRET`, `TIENLEN_SIGN_KEY`): `npx supabase secrets set --env-file <file>`, then delete the file.
2. Deploy the function: `npx supabase functions deploy tienlen-deal`.
3. Sync the game with the matching `NEXT_PUBLIC_TIENLEN_DEAL_VERIFY_KEY`.
4. Push `main` as in the usual release (no database migration is part of this feature).

A game-only update skips steps 1 and 2. The function stores nothing and has no database tables; its limits (the operator can compute every deal, no rate limit, a changed signing key invalidates old signatures) are in its README.

## Maintenance

**Unused images.** A cover or avatar is uploaded as soon as it is cropped, before the post or profile is saved, so replacing it twice before saving or closing the editor leaves files nobody uses (replaced and removed covers and avatars of saved posts and profiles are deleted automatically). To remove them:

```bash
export SUPABASE_URL=https://<ref>.supabase.co
read -rs SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY   # paste the service role (or secret) key; not echoed
npm run images:cleanup                   # dry run: lists what it would delete
npm run images:cleanup -- --apply        # deletes them
```

Files that no post cover (drafts included) or profile avatar uses are deleted, but only when older than 24 hours (`--min-age-hours=<n>`), so an upload still being edited survives. The service role key bypasses every access rule: never commit it or pass it on the command line.

## Status

- The app runs fully on Supabase; the NestJS backend and its VPS/Docker/GitLab files were removed (git history keeps them).
- Cloudflare Pages serves the frontend only; database migrations and the feed function are applied by hand (Deployment, step 1).
- Unused images are cleaned up by hand (Maintenance); a scheduled job is not set up. More ideas are in `docs/ideas.md`.
