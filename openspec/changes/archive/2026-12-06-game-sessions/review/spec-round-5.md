# Spec review — game-sessions, round 5 (spec mode)

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|----------|----------------|-------|----------------------------------------|----------------------|
| minor | specs/game-sessions/spec.md:153 (R5-01) | The stored changes of a choice omit `updatedAt` ("the chosen index, the status and turn 0"), while a decision's include it. Design decisions 2 and 5 set `updated_at` on every write, including the choose batch. No requirement says which actions advance `updatedAt`. | `updatedAt` is returned to clients and sets the list order. A spec-only reading could leave it unchanged on a choice, so a freshly chosen story would not rise to the top of the list. | Add `updatedAt` to the choice's changes, or define `updatedAt` once in 'Story representation' as the time of the last stored change. Have task 4.4 check that a first choice advances it. |
| nit | specs/game-sessions/spec.md:176 (R5-02) | "belongs to another owner or to no owner": every story has an owner (`owner_id not null`). The case meant is a request with no valid owner cookie. | No implementation would change: anonymous-owner and design decision 3 already settle it. | Reword to "does not belong to the requesting owner (including a request with no valid owner cookie)". |

## Verdict

Ready to implement. The two specs, the design and the tasks agree on these points: the check order, the state rules, idempotency, atomicity and the race guard. The generator and fallback contracts match the code that the grounding cites. Every Requirement maps to at least one task. The two remaining findings are clarifications and do not block implementation.
