# Tasks

## 1. Pure client logic

- [ ] 1.1 Add `src/client/failure.ts` with the `Failure`, `ApiResult` and `Reaction` types, the `REACTIONS` table keyed by `ErrorCode | "unreachable"` (design decision 6) and `reactionTo(failure)`, importing `ErrorCode` with `import type`; verify with `failure.test.ts` that `llm_unavailable`, `internal` and `unreachable` give `retry`, `unknown_leader`, `invalid_input` and `rate_limited` give `fix_input`, `conflict` gives `reload` and `not_found` gives `missing`, and that `npm run typecheck` passes
- [ ] 1.2 Add `parseFailure(body)` to `src/client/failure.ts` (design decision 5); verify with unit tests that `{ error: { code: "llm_unavailable", message: "The narrator is unavailable right now. Please try again." } }` returns that code and message unchanged, and that `undefined`, a string of HTML, `{}`, `{ error: { code: "nope", message: "x" } }`, `{ error: { code: "conflict" } }` and `{ error: { code: "conflict", message: "" } }` each return code `unreachable` with the "Could not reach the server. Please try again." message
- [ ] 1.3 Add `src/client/text.ts` with `lengthState(value, { min, max })` (design decision 9); verify with `text.test.ts`: `"T"` against 2-80 is `too_short` with length 1; `"  tim cook "` is `ok` with length 8; a string of only spaces against 1-600 is `too_short` with length 0; 600 characters is `ok`; 601 is `too_long`; 600 characters followed by spaces is `ok`

## 2. API client and request hook

- [ ] 2.1 Add `src/client/api.ts` with `createStory`, `listStories`, `getStory`, `chooseTurningPoint` and `submitDecision`, each returning `ApiResult` typed with `StoryDto` / `SummaryDto[]` through `import type`, sending JSON bodies named as in `specs/game-sessions` and turning a thrown `fetch`, a non-JSON body or a non-2xx status into a failure through `parseFailure`; verify `npm run typecheck` and `npm run lint` pass and that the module has no value import from `src/server/`
- [ ] 2.2 Add `src/client/use-request.ts` (design decision 7): `run` ignored while a request is in flight (ref guard), the last request kept for `retry`, the failure cleared on the next `run`, `onSuccess` called with the data; verify `npm run typecheck` and `npm run lint` pass (including the React hooks rules)

## 3. Home page

- [ ] 3.1 Add `src/client/new-story-form.tsx`: labelled name input in a `<form>`, length check with `lengthState` against limits received as props, create through `useRequest`, `router.push("/s/" + id)` on success, input and submit disabled with a "finding turning points" status while pending, message and retry control according to the reaction; verify in `npm run dev` that "T" shows the 2-80 message with no request in the Network panel, a known name opens `/s/<id>`, a nonsense name shows the API's unknown-leader message with the text kept, and Enter submits
- [ ] 3.2 Add `src/client/story-list.tsx`: load `listStories()` in an effect, "loading" text, message with retry on failure, nothing at all for an empty list, and per entry the leader's name, the turning point's title and year or "turning point not chosen yet", the status in words and a link to `/s/<id>`; verify in `npm run dev` that a fresh private window shows no list or heading, and that after creating stories in different states each is listed in the returned order with the right text and link
- [ ] 3.3 Rewrite `src/app/page.tsx` as a Server Component shell that keeps the title and introduction and mounts `<NewStoryForm>` with `TYPED_NAME_MIN` and `LEADER_NAME_MAX` from `src/server/story/rules.ts` as props, then `<StoryList>`; verify `npm run build` succeeds and reports `/` as prerendered

## 4. Story page

- [ ] 4.1 Add `src/client/story-view.tsx` with presentational components: the header (leader name, role, link to the home page), the turning point cards as buttons, the turn list (narrative, then the decision when recorded, turn 3 labelled as the epilogue) and the decision form with the "used of 600" counter and a too-long mark; all story text in `whitespace-pre-wrap break-words` elements as text nodes; verify `npm run typecheck` and `npm run lint` pass and that the file contains no `dangerouslySetInnerHTML`
- [ ] 4.2 Add `src/client/story-screen.tsx` (design decision 8): unwrap the id with `use(params)`, load the story in an effect with a reload counter and a stale-response guard, hold the `Load` state and the decision draft, run choose and decision through one `useRequest`, apply the reaction (`retry` and `fix_input` drawn next to the control, `reload` bumps the counter and sets the notice, `missing` shows the not-found view) and pick the view with an exhaustive `switch` on `status`; verify in `npm run dev` that a full story can be played to the epilogue, that the draft clears only after a successful decision, and that a reload at each step shows the same story
- [ ] 4.3 Add `src/app/s/[id]/page.tsx` as a Server Component shell with explicitly typed `params`, rendering `<StoryScreen>` with `DECISION_MAX` as a prop inside `<Suspense>` with the loading fallback (design decision 4); verify `npm run build` succeeds with no "outside of Suspense" error and lists `/s/[id]`
- [ ] 4.4 Check the failure paths in `npm run dev` with the browser's Network panel: with request blocking on `/api/sessions/*` a decision shows the "could not reach the server" message, keeps the typed text and the retry control sends the same body; with `LLM_MODELS` set to a model id that does not exist a decision shows the API's narrator-unavailable message with retry; `/s/123` and a story opened in a second private window show the "story not found" view; a decision submitted in tab B after tab A answered the same turn differently reloads the story and shows the "moved on" notice; verify each matches its scenario in `specs/play-ui/spec.md`

## 5. Layout and documentation

- [ ] 5.1 Check both pages at a 360 px wide viewport (browser device toolbar) in the `choosing`, `active` and `finished` states and with an error message shown; verify there is no horizontal scrollbar and every control can be tapped, and fix any spacing that fails
- [ ] 5.2 Update `docs/spec.md` section 9 to match `specs/play-ui/spec.md` (messages come from the API, conflict reloads the story, the list and story loading states), and add `src/client/` and `src/app/s/[id]/` to the layout in `CLAUDE.md` and `README.md` with the rule that `src/client/` imports from `src/server/` only with `import type`; verify every listed path exists

## 6. Integration

- [ ] 6.1 Run `npm run verify` (lint, typecheck, tests, build) and fix anything it reports; verify it exits with code 0
- [ ] 6.2 Manual pass in a browser against Neon with `npm run dev`: start a story from the home page, pick a turning point, submit three decisions to the epilogue, reload mid-story, reopen the story from the home list, open a finished story (read-only, "start a new story" link), submit a decision containing `<b>bold</b>` and see it literally, double-click a card and see one choose request; verify each step matches the spec and record the run in the README section "How the results were verified"

## Workflow follow-up

- Review the specs with `/aleks-tool:spec-review play-ui` before `/opsx:apply play-ui`.
- Archive the change with `/opsx:archive play-ui` after the implementation review.
