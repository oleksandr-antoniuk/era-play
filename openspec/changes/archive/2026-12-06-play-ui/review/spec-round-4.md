# Spec review — play-ui, round 4

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|---|---|---|---|---|
| minor | design.md:128 (decision 7; task 3.2) | The story list has no stale-response rule. Its hide cleanup only turns a failed state that already exists into loading. A list request that fails after the hide still stores a failure. Overlapping list loads have no ordering rule. | A slow list failure shows a stale message on Back, which breaks "a message disappears when the visitor leaves the page". The task 3.2 check uses request blocking, which fails before the hide, so it cannot catch this. | Ignore a list response whose effect was cleaned up, as decision 8 does for the story. Run the retry through the same effect, for example with a counter. |
| minor | specs/play-ui/spec.md:84 | "Missing story" covers `not_found` "on any action". Every scenario and the task 4.4 check cover only loading. | The `missing` reaction on an action is never exercised. Showing it as a plain message would pass every check. | Add a scenario and a check in task 4.4: clear the owner cookie, submit a decision, and the "story not found" view appears with no retry. |
| minor | specs/play-ui/spec.md:57 | The spec does not say whether a failed re-show load of the list replaces the list on screen or keeps it next to the message. | Two implementations would both pass task 3.2. | Say that a failure replaces the list with the message and the retry control, matching the story page's `Load` state. |
| nit | proposal.md:11 | The proposal says "2-3 turning points". The API returns 1-3. | None. | Change it to "the 1-3 turning points the API returns". |
| nit | proposal.md:50 | Impact says the tests cover "mapping an error code to its message". The design has no per-code message table. | None. | Change it to "to its reaction". |
| nit | specs/play-ui/spec.md:120 | The finished-story requirement does not mention the turning point title and year that the active story shows. | Only a visible difference. | Add them. |
| nit | specs/play-ui/spec.md:44 | "The status in words" leaves the labels open. | Only the wording users see differs. | Name the three labels. |

## Verdict

The spec is ready to implement. There are no blockers or majors.

- **Contract:** it matches the `game-sessions` API. That covers the endpoints, body fields, the seven error codes plus `unreachable`, and the 1-3 turning points.
- **Coverage:** every requirement maps to a task.
- **Activity and hook identity:** the handling is consistent across the spec, design decisions 7 and 8, and tasks 2.2, 3.1 and 4.2.

The first minor (the list's stale-response guard) is the most worthwhile fix before apply. The other two minors close small gaps in coverage and wording.
