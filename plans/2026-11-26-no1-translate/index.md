# Plan Record: English reading mode (UI dictionary + on-demand machine translation)

<!-- workflow-record version:4 kind:plan tracker-id:PLAN-20261126-translate -->

Tracker ID: PLAN-20261126-translate
Created: 2026-11-26 11:15 +07
Last updated: 2026-11-26 13:20 +07
Status: Implemented
Plan mode: Exited
Execution readiness: Ready
Execute mode: Active
Resume instruction: Invoke $execute on <repo>/plans/2026-11-26-no1-translate (tracker PLAN-20261126-translate), read index.md and every manifest file, keep this exact bundle as the execution source of truth, and continue updating it until explicit exit.
Workspace: machine A /home/hoangkktt/workspaces/blog-l2m, machine B /home/hoangnh17/workspaces/tool/blog-l2m (no Docker)
Repository: gitea origin https://gitea.com/hoang170702/blog-l2m.git (work lands), github remote (Pages); `main` at 60c4b05

<!-- workflow-active-snapshot:start version:2 -->
## Active Snapshot

Profile: Durable
Required references: references/intake.md, references/implementation.md
Goal: A VI/EN switch. Vietnamese stays the default and the only stored language. In EN the public interface uses a dictionary in code and a post's title, excerpt and body are machine-translated on demand, never stored: on-device Translator API when the browser has it, else a `translate` Edge Function calling Google Cloud Translation (key server-side, rate-limited), else a link to translate.google.com.
Current state: Implemented (P01–P03, machine B), merged into `main`, audited.
Accepted decisions: D1–D5
Open items: None
Next safe action: machine A / user: `npx supabase functions deploy translate`, optionally the key + GCP quota cap (README step 6); push `main` to GitHub; smoke EN in Chrome (device tier) and Safari (function or link tier).
<!-- workflow-active-snapshot:end -->

## Resume Checkpoint

- Last completed: P01–P03 (2026-11-26 13:20 +07).
- Current work: none.
- Blocking decision or dependency: none.
- Next safe action: deploy the function (machine A) and smoke.
- Deferred work: none.

<!-- workflow-manifest:start -->
index.md
decisions.md
plan.md
verification.md
evidence.md
phases/P01-ui-dictionary.md
phases/P02-content-translation.md
phases/P03-docs.md
<!-- workflow-manifest:end -->
