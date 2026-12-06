# P01: UI dictionary and switch

Status: Completed (2026-11-26 13:20 +07, machine B)
Depends on: None
Wave: 1
Owned scope: `frontend/src/lib/i18n.tsx`, `frontend/src/components/LanguageToggle.tsx`, `Layout.tsx`, `HomePage.tsx`, `PostPage.tsx`, `CommentSection.tsx`, `Status.tsx`, `Pagination.tsx`, `ShareButtons.tsx`, `FollowButton.tsx`, `ReportButton.tsx`, `NotFoundPage.tsx`, `UserMenu.tsx`, `main.tsx`, tests
Produces: `useLang()` / `t()` and a VI/EN toggle in the header

## Tasks

- [x] `lib/i18n.tsx`: `Lang`, `getLang()`/`setLang()` (localStorage `lang`, default `vi`, sets `document.documentElement.lang`), `LangProvider` + `useLang()` returning `{ lang, setLang, t }`; `t(vi, vars?)` looks the Vietnamese string up in the `en` dictionary and fills `{name}` placeholders; unknown keys return the Vietnamese text. Dictionary of ~80 entries for the files above.
- [x] `LanguageToggle`: a `btn-ghost` showing `EN` / `VI` next to the theme toggle.
- [x] Replace the public strings with `t(...)`; `formatDate` gets a locale parameter (`vi-VN` / `en-GB`).
- [x] `main.tsx`: wrap the app in `LangProvider`; apply `lang` before first paint.
- [x] Tests: `i18n.test.tsx` (default, persistence, placeholder, unknown key); App test: header reads "Write" after toggling.

## Verification

typecheck, lint, vitest, build.

## Rollback or Recovery

Revert the merge.

## Execution Notes

- Commit 42b74f8. `lib/i18n.ts` (pure: dictionary, `getLang`, `translate`, context) + `lib/LangProvider.tsx` (component) to satisfy the fast-refresh lint rule. ~95 dictionary entries. Converted: Layout, HomePage, PostPage (+ LikeButton, BookmarkButton, SeriesNav, RelatedPosts, PostBody), CommentSection, Status, Pagination, ShareButtons, FollowButton, ReportButton, NotFoundPage, UserMenu, ThemeToggle, PostCard (date locale). `i18n.test.tsx` 4 tests incl. a placeholder-consistency check over the whole dictionary.
