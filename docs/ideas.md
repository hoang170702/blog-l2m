# Product ideas

Backlog of product ideas for L2M Blog, from a product review of the current code (2026-11-23). Nothing here is scheduled; an idea moves into a plan once it is picked.

Current baseline: multi-author Markdown posts, Google/GitHub sign-in, categories (admin) and tags (any author), guest comments shown immediately, search over title, excerpt and content without accents, author pages, one 16:9 cover per post, static SPA on GitLab Pages talking to Supabase.

## Done

Details and commits are in `plans/2026-11-23-no1-blog-monorepo/` (decisions D34-D50, evidence A016-A038).

- 2026-12-25 salary calculator (`/tinh-luong`): Vietnamese gross to net, worked out in the browser. Reached from the "Tính lương" tab on the board game's home page, not from the blog's own menus. Figures and sources in `frontend/src/lib/salaryRules.ts` (one entry per period in force), calculation in `salary.ts`. Not included: net to gross, employer cost, tax-free allowances, probation, foreign employees.
- 2026-12-23 AI crawlers: `robots.txt` and a Pages middleware (403) turn away the AI crawlers that give their own name; search engines and link previews are unaffected (README, AI crawlers). Known gap: browser-like bots and direct Supabase reads still get through.
- 2026-12-22 flow test fixes: on-device translation bounded by a 15 s timeout (EN no longer stuck on "Đang dịch…"); `/following` needs sign-in; malformed or past-the-end `?page=` handled; related posts skip hidden posts; fonts never inlined (CSP `font-src 'self'`); category pill no longer holds the meta dot. Left open: search matches substrings ("tron" hits "trong"); login, dashboard and reader dock are not translated in EN.
- Comments without moderation (D34).
- One 16:9 cover per post, no images in the body (D37).
- Only the author edits a post; admins may delete (D38).
- Replaced, removed and deleted covers are deleted from Storage (D39).
- Search over title, excerpt and content, ignoring case and Vietnamese accents (D40).
- Author page `/u/:id` (D41).
- 2026-11-24: RSS feed and sitemap (Edge Function `feed`); reading time, table of contents and related posts; view counts (one per address, post and hour) and likes; one level of comment replies; local autosave in the editor; scheduled publishing; reports with an admin queue, account suspension, and rate limits on new posts (10/hour) and image uploads (30/hour); delete from the post page for the author or an admin; profile page. Migrations `20261124090000`-`20261124090200`.
- 2026-11-25 (R4, one feature branch each, merged into `main`): dark theme (D45); share buttons (D46); comment counts and view/like totals on the dashboard (D48); bookmarks (D42); admin hide via `posts.hidden_at` (D49); profanity mask with partial IP, full IP + device for admins/author, IP blocks (D50); follows and `/following` (D43); series (D47); in-app notifications (D44). Migrations `20261125100000`-`20261125150000`. Dropped: draft preview links (idea 7), CSS default covers (idea 10).
- 2026-11-25: "Nghe bài viết" with the browser's Web Speech API (`plans/2026-11-25-no1-audio/`, D1). No storage, no server. The user first wanted four regional voices (nam/nữ Bắc, nam/nữ Nam): only paid Vietnamese TTS (FPT.AI, Viettel, Zalo) has them and the free tiers cover about one post-voice a day, so voice choice was dropped.
- 2026-11-26: English reading mode (`plans/2026-11-26-no1-translate/`): VI/EN switch, dictionary for the public interface (~90 strings), on-demand translation of a post in three tiers (device Translator API → `translate` Edge Function with Google Cloud Translation → Google Translate link). Nothing stored (D1).
- 2026-11-25: member chat (`plans/2026-11-25-no3-chat/`, migration `20261125170000`): one shared room + private 1-1 threads over Supabase Realtime, profanity mask, 20/min limit, per-user blocks, 90-day room retention, admins cannot read private threads (D2). Floating dock + `/chat`.
- 2026-11-25: UI review with the evondev `ui-ux` skill (14 rows; all fixed except the data row): friendly error state with retry, status-color tokens for both themes, header rows, meta separators, logo/hero contrast, dark primary contrast via `--c-on-primary`, card hover without motion, two-column grid from `lg`. Then reading preferences (`plans/2026-11-25-no2-reading-prefs/`): text size and font picker on the post page, device-local, default unchanged.
- 2026-11-25: security-audit fixes (migration `20261125160000`): one like notification per liker and post and one new-post notification per follower and post (unique index, `on conflict do nothing`), no follower notification for a post an admin hid, the API role may only update `comments.status` (authors could rewrite `content`, `masked`, `client_hint` before), and the read-aloud Markdown stripper uses bounded regexes (an unclosed `<a<a…` body of 40 kB took 5 s to convert before, 20 ms after).
- 2026-11-25: chat fix (migration `20261125180000`): `messages.user_id` referenced `auth.users`, so the client's `author:profiles!messages_user_id_fkey` embed failed and the room never loaded; the key now references `public.profiles`. Read-aloud and reading preferences moved from two cards above the cover into a floating rail on the right edge (`ReaderDock`).
- 2026-11-25 (evening, machine A): read-aloud voice picker (every voice the device offers, Vietnamese first, remembered in `localStorage`); the reading panel renamed "Cỡ chữ & font"; read-aloud seek ("Đoạn x/N" slider), rate/voice changes continue from the current paragraph, and consecutive paragraphs are spoken as one utterance (up to 800 characters, 200 for Chrome "Google" voices) because Edge online voices paused 4-5 s before every utterance.
- 2026-11-25 (evening): Safari fix: the CSP `connect-src` lacked `wss://<ref>.supabase.co`; Safari (unlike Chrome) does not let an `https:` source cover WebSockets, so the Realtime subscription threw "The operation is insecure" and every page crashed for signed-in Safari users. `connect-src` now lists the `wss://` origin and a refused socket only disables live chat updates.
- 2026-11-25 (evening): responsive pass at 390/820/1440 px with Playwright screenshots: reader controls become a bottom-left pill below `lg`, dashboard menu scrolls on one line, long member emails wrap, my-posts actions move under the title on phones, guest header fits one row on phones, home shows two columns from `md`, editor shows write and preview side by side only from `2xl`.
- 2026-12-05: board game on `/games` (🎲 in the header): Caro and Tiến lên from the separate board-game project, exported and copied by `scripts/sync-board-game.mjs` into `frontend/public/board-game/` (generated, committed). Online play has no server: the creator's browser hosts the room over Supabase Realtime (broadcast and presence on the blog's project); joiners use a link with the room code and the host key fingerprint; actions and snapshots are signed; the room ends when the host leaves. Tiến lên online keeps hands secret through the stateless Edge Function `supabase/functions/tienlen-deal` (commit-reveal seed, deterministic deal from a server secret, each hand encrypted to its owner, every card signed). Known limits are listed under Board game below.
- 2026-12-12 (image storage phase 1, branch `feature/image-storage-r2`, local only): image references with a prefix (`r2:<key>` served at `/img/<key>`, `gd:<id>` reserved for the Drive backup), one resolver (`postImageUrl`), the `upload_target` site setting (`supabase` default, admins switch it at `/dashboard/settings`), and Cloudflare Pages Functions for R2 upload and reads (`functions/`). Uploads keep the same rules (signed in, not suspended, 30 an hour for non-admins counted in the database together with Storage uploads, types, 2 MiB). Google Drive as the last tier (OAuth refresh token, owner's account). Migration `20261126100000`. Setup and tests: README, Image storage.

## Accepted direction

### Comments without moderation (done, D34)

Anyone may comment and the comment shows immediately; there is no approval step.

Scope: one migration, `submit_comment`, frontend, tests. No backfill: comments have no production data yet.

- Migration (forward-only): `comments.status` defaults to `approved`; `submit_comment` inserts `approved` explicitly and keeps the 3 comments/min per client limit. The `pending` enum value stays in the type but is no longer written, and the UI never shows it.
- The post author and admins can hide (`rejected`) a comment, show it again (`approved`), or delete it. Hide/delete exist only to remove spam after it shows.
- Touchpoints:
  - `frontend/src/api/endpoints.ts`: `submitComment` returns `APPROVED` (264); drop the pending count from dashboard stats (437-457); the row status type (68).
  - `frontend/src/api/types.ts`: `CommentStatus` (53), `pendingComments` (74).
  - `frontend/src/pages/CommentSection.tsx`: replace the "hiển thị sau khi được duyệt" message (82) and refetch the list so the new comment appears.
  - `frontend/src/pages/admin/DashboardPage.tsx`: remove the "Bình luận chờ duyệt" card (74-75).
  - `frontend/src/pages/admin/CommentsPage.tsx`: labels "Đang hiện" / "Đã ẩn" (13-14); default filter "Tất cả" (24); buttons "Ẩn", "Hiện lại", "Xoá" instead of "Duyệt" / "Từ chối" (88-102).
  - Tests: `frontend/src/App.test.tsx` (48-66), `supabase/tests/database/functions_test.sql` (36), `supabase/tests/database/access_test.sql` (20).
  - Decision D31 in the plan bundle.

## Engagement

- Email the author about new comments on their posts (Supabase Edge Function); in-app notifications exist, email does not.
- Notify followers when a scheduled post's time arrives (today the notification goes out when the author publishes, which for a scheduled post is before it is readable).

## Reading in English

- Translate the dashboard, editor, chat and reader-rail interface (dictionary only, no cost).
- Translate list titles on the home page (costs per page view with tier 2; fine with tier 1 only).
- More target languages: one more entry in `TARGETS` (function) and `Target` (client), plus the dictionary.
- Server-side cache in a `private` table if the free tier ever runs short (the user chose not to store translations for now).

## Chat

- Report a private message to admins (today only block + suspension exist; admins cannot read threads by design, so a report would have to carry the message text).
- Web Push when the tab is closed; images and reactions; quoting; search in chat; channels per category if the shared room gets noisy; typing indicator via broadcast.

## Board game

- Reconnect to a seat after a reload: the joiner's key pair lives only in memory, so a reloaded guest loses the seat; the host reload ends the room. Persisting the key per room (with the seat's playerId) would fix the guest side; the host side needs the room state persisted too.
- Rate limit for `tienlen-deal`: the function is stateless and has no limit; a limit belongs at the platform or in a table-backed counter (which would be its first state).
- Quick match and the public room list over Realtime (today both need the server API, so the online lobby shows them only on the server build).
- Tiến lên timeouts when the turn timer is 0: the server-side auto-play is not ported to the browser host yet.

## Writing

- Reading preferences follow-ups: line-height and column-width options; apply the size to the home cards too if readers ask; sync the choice to the account once a settings table exists.
- Audio follow-ups: regional voices through FPT.AI/Viettel TTS (paid, Edge Function + `post-audio` bucket, see the audio plan's context.md); author recordings per post (researched as Option B there); highlight the paragraph being read.

## Community safety

- Profanity filter matches whole words only; split or disguised spellings ("đ.m", "v c l") get through. A normalization step (strip punctuation between single letters) would catch more.
- IP blocks are temporary by nature (mobile networks, VPNs); a block by account for signed-in commenters would be stronger once comments require sign-in.
- Left open after the 2026-11-25 security audit (low impact, not fixed): an author can escape an admin hide by deleting and re-creating the post (a hide by author, i.e. suspension, already exists); the post author sees the full address and device of commenters by design (D50); `posts.hidden_by` is readable by the author; no retention limit on `private.comment_clients`; GitHub Actions in `.github/workflows` are pinned to major tags, not commit SHAs; the two moderate `npm audit` findings are build-time only (`postcss-selector-parser` via `@tailwindcss/typography`).

## Measurement

- Cookie-less analytics such as Umami or Plausible.
- Pick one north-star metric, for example "posts read past 50% per week" or "authors who publish at least one post a month".

## Housekeeping

- Released 2026-11-25 (machine A): production has every migration up to `20261125180000`, GitHub Pages serves `main`. When `actions/deploy-pages@v4` fails with `Failed to create deployment (status: 500)` (seen twice that night; build fine), re-running the failed job usually fails again; `gh workflow run deploy-pages.yml -R hoang170702/blog-l2m --ref main` worked. The action still runs on Node 20 (deprecated); bump it.

## Suggested order

1. Verify on Supabase cloud what machine B could not: IP and user-agent capture in `private.comment_clients` (locally the address is `unknown`), the Edge Function `feed`, and every new page in a browser.
2. Clean up covers uploaded but never saved (scheduled job over `storage.objects` not referenced by `posts.cover_image_path`; needs an Edge Function with the service key, because Storage files cannot be deleted through SQL).

## Rejected

- Per-post Open Graph / Twitter meta tags prerendered in CI: not needed.
- Showing only signed-in users' comments immediately while keeping guest moderation: replaced by "comments without moderation" for everyone.
