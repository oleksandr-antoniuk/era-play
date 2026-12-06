<!-- requirements-hash: 38ea4899b376 -->

## Projects

- **era-play** (own project). It is not in the `codesearch-mcp` index (`list_projects` does not list it), so every fact below comes from reading files on disk and from text search. Citations use `era-play:<path>:<line>`. The server code cited here is unchanged since the previous grounding (git status shows no modified file under `src/`).
- No related projects. The pages call only era-play's own `/api/sessions` endpoints, added by the `game-sessions` change. That change is not archived: `openspec/specs/` holds only `.gitkeep`, so the baseline API spec is `openspec/changes/game-sessions/specs/game-sessions/spec.md`.

## Contract

- **`StoryDto`**: `ReturnType<typeof toStoryDto>` = `{ id, status, leader: { name, role }, turningPoints, chosenPointIndex, turns: { index, narrative, decision }[], createdAt: string, updatedAt: string }`. Turns are sorted by index. `era-play:src/server/sessions/rules.ts:65-78,97`
- **`SummaryDto`**: `{ id, status, leader: { name, role }, turningPoint: { title, year } | null, updatedAt: string }`. `turningPoint` is null when `chosenPointIndex` is null. `era-play:src/server/sessions/rules.ts:80-95,98`
- **`status`**: `"choosing" | "active" | "finished"`, enforced by a DB check. `chosenPointIndex` is `number | null`. `era-play:src/server/db/schema.ts:23-24,29-30`
- **Turning point fields**: `{ title: string, year: number, summary: string }`; title 1-120, summary 1-300, year an integer >= 1700 and <= the current year. The model may return 1-3 points (the proposal says "2-3"; the design says the page does not assume a count). `era-play:src/server/story/rules.ts:5-8,31-38,49-53,77`
- **Turns / epilogue**: `DECISIONS_PER_STORY = 3`; decision index 2 finishes the story and writes turn 3, whose `decision` stays null. `era-play:src/server/story/rules.ts:12`, `era-play:src/server/sessions/rules.ts:50`, `era-play:src/server/sessions/store.ts:111-128`
- **`ErrorCode`**: `keyof typeof ERRORS` = `invalid_input | not_found | conflict | unknown_leader | rate_limited | llm_unavailable | internal` (exactly 7). The design's `REACTIONS` table keys are these 7 plus `unreachable`. `era-play:src/server/http/errors.ts:3-16`
- **Error messages and statuses**: 400 "The request is invalid.", 404 "Story not found.", 409 "That action does not fit the current state of the story.", 422 "That name is not a business leader we recognize.", 429 "Too many stories created today. Please try again later.", 503 "The narrator is unavailable right now. Please try again.", 500 "Something went wrong. Please try again." `era-play:src/server/http/errors.ts:4-13`
- **Custom messages**: `ApiError` accepts an optional message, but every `new ApiError(...)` in `src/` passes only a code, so every body carries the table message. `era-play:src/server/http/errors.ts:18-26`, `era-play:src/server/sessions/service.ts:44,54,56,76,79,116,117,137,151,177`
- **Error body**: `Response.json({ error: { code, message } }, { status })`. `era-play:src/server/http/errors.ts:28-30`
- **`POST /api/sessions`**: body `{ leaderName }`; success `201` + `StoryDto` (status `choosing`, no turns). `era-play:src/app/api/sessions/route.ts:5-16`, `era-play:src/server/sessions/service.ts:67-86`
- **`GET /api/sessions`**: `{ sessions: SummaryDto[] }`. `era-play:src/app/api/sessions/route.ts:18-24`
- **`GET /api/sessions/[id]`**: `200` + `StoryDto`; `params` typed by hand as `{ params: Promise<{ id: string }> }`. `era-play:src/app/api/sessions/[id]/route.ts:5-14`
- **`POST /api/sessions/[id]/choose`**: body `{ pointIndex }` (int >= 0); `200` + `StoryDto`. `era-play:src/server/sessions/rules.ts:9`
- **`POST /api/sessions/[id]/decisions`**: body `{ turnIndex, decision }` (`turnIndex` int >= 0); `200` + `StoryDto`. `era-play:src/server/sessions/rules.ts:10-13`
- **`TYPED_NAME_MIN` / `LEADER_NAME_MAX` / `DECISION_MAX`**: exported values 2, 80, 600. `era-play:src/server/story/rules.ts:3-4,9`
- **Length measure**: `z.string().trim()` then a refine on `value.length` (UTF-16 code units); `typedNameSchema = text(2, 80)`, `decisionSchema = text(1, 600)`. `era-play:src/server/story/rules.ts:22-29,40-41`
- **Value imports that would pull server code into a client bundle**: `story/rules.ts` imports `zod` (`era-play:src/server/story/rules.ts:1`); `sessions/rules.ts` imports `zod` and the story schemas (`era-play:src/server/sessions/rules.ts:1-3`); `http/errors.ts` imports `LlmUnavailableError` from `@/server/llm/fallback` (`era-play:src/server/http/errors.ts:1`). `StoryDto`, `SummaryDto`, `ErrorCode` are type-only exports.
- **Generated route types**: route handlers type `params` by hand because `tsc --noEmit` runs before `next build` (`era-play:src/app/api/sessions/[id]/route.ts:5-6`); the root layout uses the generated `LayoutProps<"/">` (`era-play:src/app/layout.tsx:20`); `verify` = `lint && typecheck && test && build` (`era-play:package.json:18`).

## Behaviour

- **Create order**: validate body (`invalid_input`) → rate limit (`rate_limited` when >= 10 created in the last 24 h) → model (`unknown_leader`, or `llm_unavailable` when the chain fails) → insert. Not deduplicated. `era-play:src/server/sessions/service.ts:67-86`, `era-play:src/server/sessions/rules.ts:5`
- **List**: `[]` with no owner cookie; otherwise at most 20 rows by `updatedAt` desc. Never `not_found`; only `internal` on failure. `era-play:src/server/sessions/service.ts:88-95`, `era-play:src/server/sessions/store.ts:76-83`
- **Not found**: `loadStory` throws `not_found` with no owner cookie, a non-UUID id (`/s/123`), or another owner's story. It runs before body parsing in choose and decisions. `era-play:src/server/sessions/service.ts:49-58,112-113,147-148`
- **Choose**: index >= `turningPoints.length` → `invalid_input` in every status; in `choosing` → generate opening; otherwise same index → current story (`200`), another index → `conflict`. `era-play:src/server/sessions/rules.ts:30-34`, `era-play:src/server/sessions/service.ts:115-118`
- **Decision**: not `active`/`finished` or no such turn → `conflict`; turn already decided → equal (trimmed) decision returns the current story, different → `conflict`; not the last turn or not active → `conflict`; else generate. `era-play:src/server/sessions/rules.ts:37-51`
- **Retry after a lost response**: resending the same `turnIndex` and decision after the turn was stored returns `200` with the stored story, no new turn. `era-play:src/server/sessions/service.ts:148-152`
- **Concurrent writes**: one atomic `db().batch`; a unique violation → `lost_race` → reload and re-plan (`current` → `200`, else `conflict`). `era-play:src/server/sessions/store.ts:41-49,99-129`, `era-play:src/server/sessions/service.ts:132-137,172-177`
- **`updatedAt`**: set on create, choose and every decision → list order is "most recently played first". `era-play:src/server/sessions/store.ts:69-70,104,125`
- **LLM latency / failure**: 15,000 ms per model attempt; whole-chain failure → `503 llm_unavailable`, nothing stored. `era-play:src/server/llm/fallback.ts:12,31`, `era-play:src/server/http/errors.ts:34-36`
- **Unexpected errors**: `500 internal`, logged server-side, no details in the body. `era-play:src/server/http/errors.ts:37-38`
- **Responses without the API's body**: an unexported method (405) or an unknown path under `/api/sessions/` gets Next's own response, not `{ error }`. `era-play:openspec/changes/game-sessions/review/spec-round-4.json:13`
- **Markup in stored text**: angle brackets are stripped only when building the prompt (`sanitizeForPrompt`); the decision is stored as submitted (trimmed), so `<b>fire everyone</b>` comes back literally in `turns[].decision`. `era-play:src/server/story/prompts.ts:7,42`, `era-play:src/server/sessions/service.ts:148,163-166`
- **Owner cookie**: `httpOnly`, `sameSite: "lax"`, `path: "/"`, one year; client JS cannot read it. `era-play:src/server/sessions/owner.ts:15-23`
- **Next config**: `cacheComponents: true`, `partialPrefetching: true`; `reactStrictMode` not set. `era-play:next.config.ts:5-6`
- **Strict Mode default**: true for the App Router since 13.5.1. `era-play:node_modules/next/dist/docs/app/api-reference/config/next-config-js/reactStrictMode.md:8`
- **Activity on navigation**: with `cacheComponents`, the left route is set to `"hidden"`: state preserved, effects cleaned up on hide and recreated on show; a few recent routes are kept hidden, older ones removed from the DOM. `era-play:node_modules/next/dist/docs/app/api-reference/config/next-config-js/cacheComponents.md:47-59`
- **Hidden DOM stays in the document** (`display: none`), so two pages can hold the same elements at once. `era-play:node_modules/next/dist/docs/app/guides/preserving-ui-state.md:17,417`
- **Resetting on hide**: the guide resets state in a `useLayoutEffect` cleanup ("Resetting stale status messages"), and also shows clearing the name in the submit handler before `router.push`. `era-play:node_modules/next/dist/docs/app/guides/preserving-ui-state.md:186-203,214-260`
- **Cleanup re-run caveat**: in development, Strict Mode can run Effect cleanup again when a hidden page becomes visible, and runs an extra setup/cleanup cycle on initial mount; the guide says "Make setup and cleanup safe to repeat". `era-play:node_modules/next/dist/docs/app/guides/preserving-ui-state.md:295,601-624`
- **Params with Cache Components**: without `generateStaticParams`, params are runtime data and access must be under `<Suspense>`; a client component can read them with `use(params)`. `era-play:node_modules/next/dist/docs/app/api-reference/file-conventions/dynamic-routes.md:50-61,151-163`
- **Lint rules**: `eslint-config-next` spreads `eslint-plugin-react-hooks` recommended rules (v7.1.1), which include `react-hooks/set-state-in-effect` and `react-hooks/refs`. `era-play:node_modules/eslint-config-next/dist/index.js:171`, `era-play:node_modules/eslint-plugin-react-hooks/README.md:82-83`
- **`set-state-in-effect` scope**: it applies to `useEffect`, `useLayoutEffect` and `useInsertionEffect`, and flags only setState calls made directly in the effect body; it does not walk into the returned cleanup function. `era-play:node_modules/eslint-plugin-react-hooks/cjs/eslint-plugin-react-hooks.production.js:46197-46244,46256,46349-46352`
- **Vitest**: `environment: "node"`, `include: ["src/**/*.test.ts"]`; `.tsx` and DOM tests would not run. `era-play:vitest.config.mts:9-10`
- **Styling base**: `globals.css` defines `--background`/`--foreground` with a `prefers-color-scheme: dark` override and `@theme inline` tokens. `era-play:src/app/globals.css:3-20`

## Impact

- **`src/app/page.tsx`** (rewritten): a route entry imported by no source file. `era-play:src/app/page.tsx:1-11`
- **New `src/app/s/[id]/page.tsx` and `src/client/*`**: neither `src/client/` nor `src/app/s/` exists; nothing depends on them. (Glob of `src/{client,app}/**`.)
- **Server modules read by the change**: `src/server/sessions/rules.ts`, `src/server/http/errors.ts` (types) and `src/server/story/rules.ts` (constants, in server shells only). None is changed.
- **`docs/spec.md` §9** (to be updated): describes static shells, client components, one data path, pending states, "a readable message with a retry where retrying makes sense", phone layout. `era-play:docs/spec.md:127-134`. §2 says "1-3 turning points" (`era-play:docs/spec.md:14`), §8 says "Model output is rendered as plain text only" (`era-play:docs/spec.md:121`).
- **`README.md` Layout block**: lists `src/app/` and `src/server/*`; no `src/client/`. `era-play:README.md:42-48`
- **`CLAUDE.md` Layout block**: lists `src/app/` and `src/server/*`; no `src/client/`. `era-play:CLAUDE.md:25-36`. No `import type` convention for client code exists yet in `CLAUDE.md`, `README.md` or `docs/` (text search for `import type|src/client` finds nothing); the design's Risks entry relies on task 5.2 adding it.

## Already true

- **Title and introduction** ("New browser"): the home page renders them with `max-w-2xl`, `px-6`, `zinc-600`/`dark:zinc-400`. `era-play:src/app/page.tsx:3-8`
- **Server limits the client must mirror**: name 2-80, decision 1-600, both after trim. `era-play:src/server/story/rules.ts:40-41`
- **"Connection lost after the turn was stored"** (next turn shown once): guaranteed by the server's `current` plan. `era-play:src/server/sessions/rules.ts:46-47`
- **"Story advanced in another tab"**: a different decision for an answered turn gets `409 conflict`; an identical one gets `200` with the current story. `era-play:src/server/sessions/rules.ts:46-47`
- **List order** ("most recently updated first"): server-side, `updatedAt` desc. `era-play:src/server/sessions/store.ts:81`
- **"Malformed id"** → `404 not_found` via the UUID check. `era-play:src/server/sessions/service.ts:54`
- **"Another browser opens the link"** → `404 not_found` (no cookie, or another owner). `era-play:src/server/sessions/service.ts:54-56`
- **"Markup in a decision"** (server side): the decision is stored and returned unstripped. `era-play:src/server/sessions/service.ts:163-166`
- **"Daily limit"**: `429 rate_limited` with "Too many stories created today. Please try again later." `era-play:src/server/http/errors.ts:8`, `era-play:src/server/sessions/service.ts:76`
- **Nothing on the UI side** (pages, client components, `/s/[id]`) exists yet.
