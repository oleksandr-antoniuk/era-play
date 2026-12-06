# Spec review — play-ui, round 3

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|---|---|---|---|---|
| minor | design.md:123 (decision 7; also decision 8 and task 2.2) | The hide cleanups are `useLayoutEffect` cleanups that "run when the page is hidden", but nothing says `reset`/`run`/`retry` keep a stable identity or what the effects depend on. A cleanup also runs whenever its dependencies change. | With `[reset]` as deps and an unmemoized `reset`, the cleanup fires on the render that stores a failure: the message disappears at once and a failed story load turns into a "Loading" that never reloads. | State that the hook's functions are stable (`useCallback` over refs, latest `onSuccess` in a ref) and that the hide effects depend only on stable values. |
| minor | specs/play-ui/spec.md:25 | A too-long name has no scenario or task; whether the name input uses `maxLength` is open; when the length message clears is open. | With `maxLength={80}` a pasted name is cut silently and the "too long" branch can never be observed; both variants pass every check. | Add a "Name too long" scenario (81 characters sends nothing, shows the 2-80 message). Say the name input has no `maxLength` and the message clears on edit. Add the check to task 3.1. |
| nit | proposal.md:11 | The proposal says "2-3 turning points"; the API returns 1-3, and the design and spec do not assume a count. | No code change. The proposal is out of date. | Change it to "the 1-3 turning points the API returns". |
| nit | specs/play-ui/spec.md:112 | The active story shows the chosen turning point's title and year; the finished-story requirement does not say whether it does. | Visible inconsistency between implementations only. | Add the turning point title and year to the finished-story requirement. |

## Verdict

The spec is ready to implement. There are no blockers or majors. The contract with the `game-sessions` API, the failure-reaction table, the Activity handling and the task traceability all hold. The two minors are worth fixing before apply. The first prevents a hook-identity bug that would wipe every failure message. The second closes the untested too-long branch of the name check.
