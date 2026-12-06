# Review brief — game-sessions

Carried-over knowledge for `diff-review`. Every review round reads this file and obeys it.
Update it after every `/review-triage`. This file is the reason round 3 costs less than
round 1.

## KNOWN CONTEXT

Facts already established. Agents must not re-derive or re-report these.

- The typecheck probe is clean on this tree (round 1). Do not report type errors without proving them.
- The write batches (`startStory`, `recordDecision`) are atomic and guarded by the `(session_id, idx)` primary key; the round 1 race defect (E3) is in the read path only (round 1).
- docs/spec.md section 7: the `conflict` row together with the Idempotency paragraph under the table matches the code; a repeated same decision on an earlier turn is 200 by that exception (round 1, refuted L6.1-1).
- The `planDecision` comment at src/server/sessions/rules.ts:36 ("`turns` are ordered by index and `decision` is already trimmed") holds for every caller (round 1, refuted L6.1-2).
- No turning-point-count constant exists; `sessions_chosen_point_index_check` and `story/rules.ts` `.max(3)` are literals by design (round 1, E13).
- Round 1 fixes are staged as tasks 7.1-7.9 in tasks.md.

## HUNT HYPOTHESES

Unresolved suspicions from earlier rounds. The planner carries each into whichever lens
owns it. Remove an entry once a round has settled it — and move the conclusion into
KNOWN CONTEXT.

| # | round | hypothesis | why still open |
|---|-------|------------|----------------|
| 1 | 1 | Lone UTF-16 surrogates (e.g. `"\ud800"`) in a decision or leader name may pass validation, spend a model call, and then fail the write with 500, as NUL does (E11). | Depends on how Neon's HTTP endpoint parses JSON; not observed in round 1. |

## DO NOT REPORT

Triaged and rejected. The verifier refutes anything matching this list. Only I add rows
here — an agent proposing an addition must ask.

| round | finding | file | why rejected |
|-------|---------|------|--------------|
|       |         |      |              |
