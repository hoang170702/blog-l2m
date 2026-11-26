# Decisions

## Accepted (user, 2026-11-26 11:05 +07)

- D1 (accepted): Vietnamese is the default and the only language stored. Nothing translated is written to the database or Storage (user: "tôi không muốn lưu thêm bản dịch").
- D2 (accepted): Interface strings of the **public reading surface** (header, home, post page, comments, share/follow/report, pagination, 404, account menu) come from a dictionary in code keyed by the Vietnamese string (`t('Viết bài')`). Dashboard, editor, chat and the reader rail stay Vietnamese in v1 (members write in Vietnamese).
- D3 (accepted): Post content (title, excerpt, body) is machine-translated on demand with three tiers, in order: (1) the browser's `Translator` API (Chrome 138+, on device, free), (2) Edge Function `translate` → Google Cloud Translation v2 with a server-side key, per-IP rate limit and a short in-memory cache, (3) a link to `translate.google.com/translate?sl=vi&tl=en&u=<post url>`. Results live in `sessionStorage` for the tab only.
- D4 (accepted): The Google Translate website widget is rejected: discontinued for new sites, mutates the DOM under React (known crashes), needs CSP relaxations.
- D5 (accepted): The language choice is device-local (`localStorage['lang']`), applied before first paint, and sets `<html lang>`.

## Rejected

- Storing translations (D1), the widget (D4), translating comments and chat (people's own words; also the cost), translating list titles on the home page in v1 (cost grows with page views; the post page is where reading happens).
