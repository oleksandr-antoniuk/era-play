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
| 2 | 1 | Cross-site protection rests only on `readJson` requiring `application/json` (CORS preflight); Origin and Sec-Fetch-Site are not checked. A route that reads its body another way, an added CORS header, or a GET that issues an owner would reopen the `era_owner` overwrite (E4). | Block note from task 7.1. |
| 3 | 1 | The fake store reads a story in one step and accepts any id and any turn idx, so no unit test reaches a database snapshot boundary, a non-UUID id cast error, or a CHECK bound mismatch; a new multi-step read in the store or a path that skips `loadStory` would stay green. | Block notes from tasks 7.2, 7.4, 7.8. |
| 4 | 1 | Nothing in `npm run verify` checks that the committed `drizzle/` migrations match `schema.ts`; raising `DECISIONS_PER_STORY` without `db:generate` still passes CI and fails in production with 23514. | Block note from task 7.4. |
| 5 | 1 | Other C0 controls and U+FFFE/U+FFFF pass the shared `text()` helper; probably harmless, unchecked for prompts and display. | Block note from task 7.3. |
| 6 | 1 | `src/app/api/health/route.ts:16,27` still log whole error objects (safe today: `select 1` has no params), and `src/server/llm/fallback.ts:123` `console.warn` may log provider messages that echo prompt text (leader name, decisions). | Block note from task 7.5. |
| 7 | 1 | The first `plan.kind` dispatch in `submitDecision` is still an `if` chain; a new `DecisionPlan` kind that has `finishes` would fall through to `writeContinuation` + `recordDecision` (same CLAUDE.md rule as E5). | Block notes from tasks 7.7, 7.8. |
| 8 | 1 | design.md:57 says the index is `on (owner_id, updated_at desc)`; the migration creates `DESC NULLS LAST` and the list query now matches it (E6). | Block note from task 7.6. |
| 9 | 1 | Against Neon, the `listByOwner` order with two or more stories and the SQL owner filter of `findForOwner`/`listByOwner` with a second valid owner are still unobserved (E9, E10). | Block note from task 7.9. |

## DO NOT REPORT

Triaged and rejected. The verifier refutes anything matching this list. Only I add rows
here — an agent proposing an addition must ask.

| round | finding | file | why rejected |
|-------|---------|------|--------------|
|       |         |      |              |
