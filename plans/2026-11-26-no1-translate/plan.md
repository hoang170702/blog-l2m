# Plan

## Strategy

One `feature/translate` branch. P01 wires the dictionary and the VI/EN switch; P02 adds the three translation tiers and the Edge Function; P03 documents. Merge `--no-ff`, security audit of the diff, push.

## Phase Table (authoritative)

| ID | Phase | Depends on | Wave | Subagent | Owned scope | Produces |
|---|---|---|---|---|---|---|
| P01 | [UI dictionary](phases/P01-ui-dictionary.md) | None | 1 | Not eligible | `frontend/src/lib/i18n.tsx`, `frontend/src/components/LanguageToggle.tsx`, public pages/components, `main.tsx`, tests | VI/EN switch for the public interface |
| P02 | [Content translation](phases/P02-content-translation.md) | P01 | 2 | Not eligible | `frontend/src/lib/translate.ts`, `frontend/src/pages/PostPage.tsx`, `supabase/functions/translate/`, `supabase/config.toml`, tests | On-demand translation of a post, three tiers |
| P03 | [Docs](phases/P03-docs.md) | P02 | 3 | Not eligible | `README.md`, `frontend/README.md`, `docs/ideas.md`, `AGENTS.md`, bundle | Docs, closure |

## Acceptance criteria

- Default load is identical to today (Vietnamese, `lang="vi"`).
- EN: header, home, post page chrome, comments form, share/follow/report, pagination, 404 and the account menu are English; the switch survives reload.
- EN on a post: the title, excerpt and body are translated. With a fake `Translator` the Edge Function is never called; without it `functions.invoke('translate')` is called once per post per tab; when that answers `not_configured`/error a banner offers the Google Translate link. Switching back to VI shows the original instantly.
- Edge Function refuses bodies over 50 segments or 20,000 characters, limits one IP to 20 calls per 10 minutes, answers 503 `not_configured` without a key.
- Checks green; pgTAP unchanged.
