# Design

## Context

See proposal.md for motivation and `specs/play-ui/spec.md` for the required behaviour.

What exists and shapes the approach:

- The five endpoints under `/api/sessions` are implemented. Success bodies are `StoryDto` and `{ sessions: SummaryDto[] }` (types exported from `src/server/sessions/rules.ts`); failures are `{ error: { code, message } }` with `ErrorCode` from `src/server/http/errors.ts`. Choose and decision requests are idempotent; create is not.
- `src/app/page.tsx` is a static title page. There is no client code, no client-side data library and no component test setup: Vitest runs in the `node` environment over `src/**/*.test.ts`.
- `cacheComponents` and `partialPrefetching` are on. In a dynamic route without `generateStaticParams`, `params` is runtime data and must be read under `<Suspense>` (`node_modules/next/dist/docs/app/api-reference/file-conventions/dynamic-routes.md`, "With Cache Components").
- `src/server/story/rules.ts` and `src/server/http/errors.ts` hold the input limits and the error codes, but both modules pull server dependencies (Zod schemas, the LLM SDK through `LlmUnavailableError`), so the browser bundle must not import values from them.
- The page draws as many turning point cards as the API returns and does not assume a count.
- With `cacheComponents` on, client navigation does not unmount the page left behind: Next hides it in React `<Activity>`, keeps its state and DOM for a few recent routes, cleans up its effects, and on Back or a link to it shows it again and re-runs its effects (`node_modules/next/dist/docs/app/api-reference/config/next-config-js/cacheComponents.md`, "Navigation with Activity"; `node_modules/next/dist/docs/app/guides/preserving-ui-state.md`).

No database schema, migration, environment variable or LLM call is added. The existing LLM calls are reached only through the API; when the whole model chain fails the API answers `503 llm_unavailable`, and the visitor sees that message with a retry control (spec: "Failures that may pass on a retry").

## Goals / Non-Goals

**Goals:**

- One data path: every read and write goes through the HTTP API, also on first load.
- All decisions about a failure (retry, fix the input, reload, not found) made in one pure, tested place.
- No new dependency.

**Non-Goals:**

- Server-rendering story data, Server Actions, a client cache or a data-fetching library.
- A component library or design system; a shared layout beyond the existing root layout.
- A client-side request timeout: a request waits as long as the server takes.

## Decisions

### 1. Pages are static server shells; client components own data and state

`src/app/page.tsx` and `src/app/s/[id]/page.tsx` are Server Components that render the frame (title, introduction) and mount client components. The client components fetch from the API in an effect and hold the state.

*Alternative — render the story on the server from `getSession`:* no loading flash, but two code paths for the same data (server render plus the API for mutations), and both pages would read cookies and the database under `Suspense`. Rejected for the single path; the cost is one "Loading…" state per page.

### 2. Module layout: `src/client/` mirrors `src/server/`

```
src/app/page.tsx              shell: heading, <NewStoryForm>, <StoryList>
src/app/s/[id]/page.tsx       shell: <Suspense> around <StoryScreen params>
src/client/api.ts             the five calls; turns any outcome into ApiResult<T>
src/client/failure.ts         pure: parse a failed response; code -> reaction table
src/client/text.ts            pure: length state of a typed text against a limit
src/client/use-request.ts     hook: one request at a time, pending, failure, retry
src/client/new-story-form.tsx name input, create, navigate
src/client/story-list.tsx     load and draw the list
src/client/story-screen.tsx   load one story, run choose/decision, pick the view
src/client/story-view.tsx     presentational: header, cards, turns, decision box
```

`failure.ts` and `text.ts` have unit tests (`*.test.ts`); the rest is thin wiring and markup, checked by hand.

*Alternative — colocate components under `src/app/`:* fewer directories, but the pure modules need a home outside route folders anyway and `src/client/` states the boundary as plainly as `src/server/` does.

### 3. Types come from the server modules by `import type`; values do not cross

`src/client/` imports `StoryDto`, `SummaryDto` and `ErrorCode` with `import type`, which is erased at compile time, so nothing from `src/server/` reaches the browser bundle and the response shapes are not restated.

The input limits are values. The server shells import `TYPED_NAME_MIN`, `LEADER_NAME_MAX` and `DECISION_MAX` from `src/server/story/rules.ts` and pass them to the client components as props.

*Alternatives:* importing the constants in client code would bundle Zod and every schema in that module; moving the constants to a shared module changes `story-generation` code for no behaviour; repeating the numbers lets them drift from the server's.

### 4. `/s/[id]` reads its param in the client component, under Suspense

The page passes the `params` promise to `<StoryScreen>` inside `<Suspense>` with the same "Loading the story…" fallback the screen uses while fetching; the screen unwraps it with `use(params)`. The page's props are typed explicitly (`{ params: Promise<{ id: string }> }`), as the route handlers do, because the generated route types do not exist when `tsc` runs in `npm run verify`.

The id is used as given in the request path (`encodeURIComponent`); a malformed id is the API's `404`, which the screen already handles.

### 5. The API client never throws: `ApiResult<T>`

```ts
type Failure = { code: ErrorCode | "unreachable"; message: string };
type ApiResult<T> = { ok: true; data: T } | { ok: false; failure: Failure };
```

`api.ts` exposes `createStory(leaderName)`, `listStories()`, `getStory(id)`, `chooseTurningPoint(id, pointIndex)` and `submitDecision(id, turnIndex, decision)`. Each sends JSON to a same-origin path and returns an `ApiResult`.

`parseFailure(body: unknown): Failure` in `failure.ts` is pure: a body of the shape `{ error: { code, message } }` whose code is a known `ErrorCode` and whose message is a non-empty string becomes that failure; anything else — a thrown `fetch`, a body that is not JSON, an HTML error page, an unknown code — becomes `{ code: "unreachable", message: "Could not reach the server. Please try again." }`. A success body is trusted as typed: it comes from this app's own API.

### 6. One typed table decides what a failure means

```ts
type Reaction = "retry" | "fix_input" | "reload" | "missing";

const REACTIONS: Record<Failure["code"], Reaction> = {
  llm_unavailable: "retry",
  internal: "retry",
  unreachable: "retry",
  unknown_leader: "fix_input",
  invalid_input: "fix_input",
  rate_limited: "fix_input",
  conflict: "reload",
  not_found: "missing",
};
```

The table is keyed by the server's `ErrorCode` type, so a new error code fails to compile until it has a reaction; its keys are also the runtime list of known codes for `parseFailure`. Components branch on the reaction with an exhaustive `switch`:

| Reaction | Create form | Choose / decision | Loading a story or the list |
| --- | --- | --- | --- |
| `retry` | message + retry | message + retry | message + retry |
| `fix_input` | message | message | message + retry |
| `reload` | message (cannot occur) | load the story again, show the notice | message + retry |
| `missing` | message (cannot occur) | "story not found" view | story: "story not found" view; list: message + retry |

A displayed failure message is always `failure.message`: the API's sentence, or the client's own for `unreachable`. The only other client texts are the moved-on notice and the "story not found" view, which replace the message for `conflict` and `not_found` on the story page; there is no per-code message table, so the wording of every message has one source.

### 7. `useRequest` — one request at a time, with retry

A small hook used by the create form and the story screen:

```ts
const { pending, failure, run, retry, reset } = useRequest<StoryDto>(onSuccess);
```

- `run(request: () => Promise<ApiResult<T>>)` does nothing while a request is in flight. The guard is a ref, because a disabled attribute set from state does not stop a second click in the same tick.
- It keeps the last `request`; `retry()` calls it again, which re-sends the same body.
- `run` clears the previous failure; a failure is stored for the component to draw; success calls `onSuccess(data)`. `pending` is false again once the request settles, whatever the outcome, so after a failure the control that sent it is usable next to the retry control; the ref guard keeps a submit and a retry from overlapping.
- `reset()` clears the failure and `pending`, releases the guard and bumps a generation counter; a request that settles under an older generation is ignored, with no `onSuccess` and no failure. The pages call it when they are hidden, so a response for a page the visitor left neither navigates nor draws a message (spec: "A response for a page the visitor left is dropped"). A choose or decision stored meanwhile is drawn by the load that runs when the story page is shown again.
- `run`, `retry` and `reset` keep a stable identity across renders: they are `useCallback`s over refs, and `onSuccess` is read from a ref holding the latest callback. That ref is written in a `useLayoutEffect` (dependencies `[onSuccess]`), never during render: `react-hooks/refs` rejects a ref write in the hook body, and a `useEffectEvent` function cannot be called from a request started in an event handler. The hide cleanups below depend on them, so this is what makes a cleanup run only on hide and unmount, not on the render that stores a failure.

The story screen uses one instance for both choose and decision, since only one of them is possible in a given status.

The create form's `onSuccess` sets a local `leaving` flag and calls `router.push("/s/" + id)`; the form is disabled while `pending || leaving`. Because Activity keeps the home page instead of unmounting it, a `useLayoutEffect` cleanup (it runs when the page is hidden; its effect depends only on stable values such as `reset` and state setters, so it does not run on other renders) clears `leaving`, the name, the length message and the failure (`reset()`), so Back or the "start a new story" link shows an empty, usable form ("Resetting stale status messages" in the preserving-UI-state guide). The story list holds `{ kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; stories: SummaryDto[] }`. Its effect loads the list on mount, whenever a retry counter changes and whenever Activity shows the home page again, so the list is fetched again on return; a ready list stays on screen until that load answers. As in decision 8, the effect sets state only in the response callback and ignores a response whose effect was cleaned up, by hiding the page or by a newer load, so only the latest load is drawn and a load that fails after the page was hidden stores nothing. The retry control's handler sets `{ kind: "loading" }` and bumps the counter, so a retry runs through the same effect. A failed load replaces a list on screen with the message and the retry control, as a failed story load replaces the story. The list's own `useLayoutEffect` cleanup, with the same stable dependencies, turns a failed list state into the loading state, so a list failure message is not shown again on return.

### 8. Story screen state

```ts
type Load =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "failed"; message: string }
  | { kind: "ready"; story: StoryDto; movedOn: boolean };
```

- An effect loads the story on mount, whenever a reload counter changes and whenever Activity shows the page again; a stale response is ignored. A response is stale when the effect was cleaned up (also by hiding the page) or when a choose or decision started after the load was sent: starting an action bumps a ref the load compares on arrival, so an older snapshot never overwrites the story an action returns. The effect sets state only in the response callback: the `react-hooks/set-state-in-effect` rule enabled by `eslint-config-next` rejects a synchronous `setLoad` in the effect body. So the event handler that bumps the counter (the reload reaction, the retry of a failed load) also sets `{ kind: "loading" }`, while a page shown again keeps the previous story on screen until the new response replaces it.
- A successful action replaces `story` with the response and clears the draft. The draft is a separate piece of state, never touched by a failure.
- A `reload` reaction sets `{ kind: "loading" }`, bumps the reload counter and records that the next loaded story is drawn with `movedOn`, which draws the notice; the next successful action clears it. A `missing` reaction sets `{ kind: "missing" }`.
- The pending "draw with `movedOn`" record lives until a load succeeds: when the conflict reload fails, the retry of that load still draws the notice.
- A `useLayoutEffect` cleanup, run when the page is hidden, clears the action failure (`reset()`), `movedOn` and the pending "draw with `movedOn`" record, and turns a `{ kind: "failed" }` load into `{ kind: "loading" }`, so a story page the visitor returns to shows no message and no notice. Its effect depends only on stable values (`reset`, state setters, refs), so the cleanup runs only on hide and unmount, never on the render that stores a failed load. A ready story stays on screen until the re-show load replaces it. The decision draft is kept, as Activity keeps it.
- The view is chosen by an exhaustive `switch` on `story.status`: cards, story with decision box, or read-only story with the epilogue label on turn 3.

After a create, the story page fetches the story again instead of receiving it from the form. This is one cheap extra read and keeps the page independent of how the visitor arrived.

### 9. Length checks match the server's

`lengthState(value, { min, max })` in `text.ts` returns the trimmed length and `"ok" | "too_short" | "too_long"`. It counts `value.trim().length` — UTF-16 code units after trimming — the same measure `src/server/story/rules.ts` uses, so the client never accepts what the server refuses. Neither the name input nor the decision box has a `maxLength` attribute: it would cut pasted text silently. The decision box says what is wrong with the counter and a disabled submit; the name input with the length message shown on submit, which is cleared when the visitor edits the name. A submit stopped by the length check calls `reset()` before showing the length message, so a failure and retry control from an earlier create are not shown next to it and a retry cannot resend a name other than the one in the input.

### 10. Markup and styling

- Tailwind utilities only, on the existing background/foreground variables and the `zinc` scale already used by the home page; the automatic dark colours in `globals.css` keep working. One column, `max-w-2xl`, `px-4` on narrow screens; cards stack vertically at every width.
- Story text is rendered as React text nodes inside elements with `whitespace-pre-wrap` and `break-words`; `dangerouslySetInnerHTML` is not used anywhere.
- Turning point cards are `<button>` elements; the name input and the decision box are in `<form>` elements with visible labels, so Enter and the submit control behave the same. A label is tied to its control by wrapping it in `<label>` or by an id from `useId()`, never a hard-coded id: a hidden page kept by Activity stays in the DOM, so two story pages can hold the same element at once. The same applies to `aria-describedby` for the counter and messages. Failure messages use `role="alert"`, pending messages `role="status"`.
- Links are plain `next/link` with the default prefetch.

## Risks / Trade-offs

- [A create request whose response was lost is not deduplicated by the API, so a retry can store a second story and count twice against the daily limit] → Accepted: the first story appears in the home list and stays playable.
- [A request can wait for every model in the chain, 15 seconds each, with no client timeout] → The pending message stays visible the whole time; the visitor can reload, and the idempotent API makes the repeated action safe.
- [No component or browser tests: a markup or wiring regression is caught only by hand] → The failure rules live in tested pure modules, and tasks.md ends with a scripted manual pass over every state.
- [An `import type` from `src/server/` turned into a value import would pull server code into the browser bundle] → Stated as a convention in `CLAUDE.md`; `next build` in `npm run verify` fails on server-only imports such as `next/headers` reaching a client component.
- [First paint shows "Loading…" before any story text] → Accepted cost of the single data path (Decision 1).
- [An unsent draft is lost on reload, and a draft typed in a tab whose story moved on stays in the box under a different turn] → Accepted; the notice tells the visitor the story changed.
