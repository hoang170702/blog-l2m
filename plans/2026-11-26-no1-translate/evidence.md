# Evidence

## Planning Evidence

- 2026-11-26 11:15 +07 (machine B): plan from `main` 60c4b05 after the chat proposal (three tiers; widget rejected). Public-surface string inventory: ~80 strings in 12 files (script over the sources).

## Approval

- 2026-11-26 11:05 +07: user "ok hay đó, làm đi" to the full proposal (three tiers + UI dictionary). Standing permissions: commit, merge into `main`, push; then security audit and patch.

## Amendments

None.

## Execution Log

<!-- workflow-action:A001 status:completed -->
- A001 (completed 2026-11-26 13:20 +07, machine B): P01–P03 on `feature/translate`, merged `--no-ff` into `main`. Security audit over `60c4b05..HEAD` (local lenses). Unsafe Sinks: translated Markdown is rendered by the same sanitized pipeline (`rehype-sanitize`, no raw HTML), so a translation cannot inject markup; the only new link is the Google Translate proxy with `rel="noopener noreferrer"`; the dictionary is static code. Secrets: the Cloud Translation key lives only in the Edge Function env; errors are logged by status, never with the URL. Access/API: the function validates types, caps 50 segments / 20k chars, limits 20 calls per 10 min per address, answers 503 without a key; CORS compares origins (SITE_URL may carry a path). Abuse/DoS (finding, Medium → mitigated): the anon key is public and `X-Forwarded-For` is client-influenced, so the per-address limit alone cannot stop someone burning the paid quota; added an hourly upstream budget (100k chars per isolate) and documented the real control, a daily quota cap on the API in Google Cloud (README step 6.3). Residual: in-memory limits reset per isolate; the quota cap is what bounds cost. Supply chain: no new npm dependency. Findings open: none.

## Handoff Notes

- Release adds two manual steps: `npx supabase functions deploy translate` and, optionally, the `GOOGLE_TRANSLATE_KEY` secret. Without the secret tiers 1 and 3 still work.
