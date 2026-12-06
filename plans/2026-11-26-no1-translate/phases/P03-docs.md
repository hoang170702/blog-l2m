# P03: Docs

Status: Completed (2026-11-26 13:20 +07, machine B)
Depends on: P02
Wave: 3
Owned scope: `README.md`, `frontend/README.md`, `docs/ideas.md`, `AGENTS.md`, bundle
Produces: documentation, deploy steps for the function, closure

## Tasks

- [x] README: feature line; deployment step "Translation (optional)": enable Cloud Translation API in the GCP project, API key restricted to it, `npx supabase secrets set GOOGLE_TRANSLATE_KEY=…`, `npx supabase functions deploy translate`; free tier note.
- [x] frontend README: i18n (`t()` keyed by Vietnamese), adding a string, translation tiers, what is not translated.
- [x] `docs/ideas.md`: Done entry; follow-ups (translate dashboard/chat UI, list titles, more languages).
- [x] `AGENTS.md`: map rows and the rule "new public UI strings go through `t()`".
- [x] Bundle closure.

## Execution Notes

- README feature line + deployment step 6 (API key, secret, deploy, **daily quota cap in GCP**), frontend README i18n/translation paragraphs, `docs/ideas.md` Done + 'Reading in English' follow-ups, `AGENTS.md` map rows + the `t()` rule.
