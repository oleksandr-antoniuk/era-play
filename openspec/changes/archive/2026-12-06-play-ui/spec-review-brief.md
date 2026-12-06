# Spec review brief — play-ui

Carried-over knowledge for `/spec-review-loop`. Every reviewer reads this file and obeys it.

## KNOWN CONTEXT

Facts already established. Reviewers must not re-derive or re-report these.

- `cacheComponents: true` keeps a left route hidden in React `<Activity>` (state and DOM kept, effects cleaned up and re-run on show). Design Context and decisions 7, 8, 10 handle it: the home form resets on hide, both pages clear failures and the moved-on notice on hide, the story draft is kept, labels use wrapping or `useId()`.
- `eslint-config-next` enables `react-hooks/set-state-in-effect`; design decision 8 sets the loading state in event handlers, not in the effect body.
- Retry re-sends the failed request even after the visitor edits the text (round 1, R1-03): this keeps the idempotent retry after a lost response working.
- Choose/decision `invalid_input` cannot be triggered from the UI (client checks and rendered cards); task 4.4 checks it with a DevTools local override.
- Responses for a hidden page (round 2, R2-01): `useRequest.reset()` bumps a generation and drops late outcomes; spec requirement "A response for a page the visitor left is dropped".
- Loading indication (round 2, R2-02/R2-05): shown only while no content is on screen; on re-show the previous story/list stays, and the hide cleanups turn a failed load into loading so no stale failure returns.
- Load vs action race (round 2, R2-03): starting a choose/decision marks an in-flight load stale (design decision 8).
- Hook identity (round 3, R3-01): `useRequest`'s `run`/`retry`/`reset` are stable and the hide cleanups depend only on stable values, so they run only on hide and unmount (design decisions 7, 8; task 2.2).
- Name length (round 3, R3-02): the name input has no `maxLength`; the length message clears when the name is edited (spec scenarios "Name too long", "Editing clears the length message"; design decision 9).
- Story list loading (round 4, R4-01/R4-03): the list has its own state union and a guarded effect like the story load (design decision 7); a failed load replaces a list on screen; only the latest response is drawn.
- Latest-callback ref (round 5, R5-03): `useRequest` writes its `onSuccess` ref in a `useLayoutEffect`, because `react-hooks/refs` rejects ref writes during render (design decision 7, task 2.2).
- Length check vs API failure (round 5, R5-01): a submit stopped by the length check calls `reset()`, clearing an earlier create failure and its retry control (design decision 9).
- `not_found` on an action (round 4, R4-02): the server returns it when the owner cookie is missing, before reading the body (`src/server/sessions/service.ts` `loadStory`); spec scenario "Story lost during an action".

## REJECTED BY FIXER

Findings the fixer declined. A reviewer re-raises one only with a new argument, by setting
`disputes` to its id — which stops the loop for an owner decision.

| round | id | anchor | reason |
|-------|----|--------|--------|
|       |    |        |        |

## DO NOT REPORT

Rejected by the owner. Only the owner adds rows here.

| round | finding | file | why rejected |
|-------|---------|------|--------------|
|       |         |      |              |
