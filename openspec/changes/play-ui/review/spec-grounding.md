<!-- requirements-hash: b8eb00cc710f -->

## Projects

- **era-play** (own project). It is not in the `codesearch-mcp` index (`list_projects` does not list it), so every fact below comes from reading files on disk and from text search. Citations use `era-play:<path>:<line>`.
- No related projects. The pages call only era-play's own `/api/sessions` endpoints, which the `game-sessions` change added. That change is not archived: `openspec/specs/` holds only `.gitkeep`, so the baseline API spec is `openspec/changes/game-sessions/specs/game-sessions/spec.md`.

## Contract

- **`StoryDto`**: `ReturnType<typeof toStoryDto>` = `{ id, status, leader: { name, role }, turningPoints, chosenPointIndex, turns: { index, narrative, decision }[], createdAt: string, updatedAt: string }`. Turns are sorted by index. `era-play:src/server/sessions/rules.ts:65-78,97`
- **`SummaryDto`**: `{ id, status, leader: { name, role }, turningPoint: { title, year } | null, updatedAt: string }`. `turningPoint` is null when `chosenPointIndex` is null. `era-play:src/server/sessions/rules.ts:80-95,98`
- **`status`**: the type is `"choosing" | "active" | "finished"`, and a DB check enforces the same values. `chosenPointIndex` is `number | null` (smallint, 0-2). `era-play:src/server/db/schema.ts:23-24,29-30`
- **Turning point fields**: `{ title: string, year: number, summary: string }`. `year` is an integer >= 1700 (a numeric string is coerced). The model may return 1-3 points. The proposal says "2-3"; the server allows 1-3. `era-play:src/server/story/rules.ts:31-38,49-53,77`
- **`turns` / epilogue**: `DECISIONS_PER_STORY = 3`. Turn idx is limited to 0-3 by a DB check. Turn 3 is written when decision 2 finishes the story, and its `decision` stays null. `era-play:src/server/story/rules.ts:12`, `era-play:src/server/sessions/rules.ts:50`, `era-play:src/server/db/schema.ts:49`
- **`ErrorCode`**: `keyof typeof ERRORS` = `invalid_input | not_found | conflict | unknown_leader | rate_limited | llm_unavailable | internal`. There are exactly 7 codes, so the design's `REACTIONS` table (7 codes + `unreachable`) covers all of them. `era-play:src/server/http/errors.ts:3-16`
- **Error messages and statuses**: 400 "The request is invalid.", 404 "Story not found.", 409 "That action does not fit the current state of the story.", 422 "That name is not a business leader we recognize.", 429 "Too many stories created today. Please try again later.", 503 "The narrator is unavailable right now. Please try again.", 500 "Something went wrong. Please try again." `era-play:src/server/http/errors.ts:4-13`
- **Error body**: `Response.json({ error: { code, message } }, { status })`. `era-play:src/server/http/errors.ts:28-30`
- **`POST /api/sessions`**: body `{ leaderName }`. Success is `201` + `StoryDto`. A new `era_owner` cookie is set only when the request had none. `era-play:src/app/api/sessions/route.ts:5-16`
- **`GET /api/sessions`**: answers `{ sessions: SummaryDto[] }`. `era-play:src/app/api/sessions/route.ts:18-24`
- **`GET /api/sessions/[id]`**: answers `200` + `StoryDto`. `era-play:src/app/api/sessions/[id]/route.ts:7-14`
- **`POST /api/sessions/[id]/choose`**: body `{ pointIndex }` (an int >= 0). Answers `200` + `StoryDto`. `era-play:src/app/api/sessions/[id]/choose/route.ts:5-13`, `era-play:src/server/sessions/rules.ts:9`
- **`POST /api/sessions/[id]/decisions`**: body `{ turnIndex, decision }` (`turnIndex` an int >= 0). Answers `200` + `StoryDto`. `era-play:src/app/api/sessions/[id]/decisions/route.ts:5-13`, `era-play:src/server/sessions/rules.ts:10-13`
- **`TYPED_NAME_MIN` / `LEADER_NAME_MAX` / `DECISION_MAX`**: exported values 2, 80 and 600. `era-play:src/server/story/rules.ts:3-4,9`
- **Length measure**: the server uses `z.string().trim()` and then refines on `value.length` (UTF-16 code units), not Zod min/max. `typedNameSchema = text(2, 80)` and `decisionSchema = text(1, 600)`. `era-play:src/server/story/rules.ts:22-29,40-41`
- **Value imports that would pull server code into the browser**:
  - `src/server/story/rules.ts` imports `zod`. `era-play:src/server/story/rules.ts:1`
  - `src/server/sessions/rules.ts` imports `zod` and the schemas from `story/rules`. `era-play:src/server/sessions/rules.ts:1-3`
  - `src/server/http/errors.ts` imports `LlmUnavailableError` from `@/server/llm/fallback`. `era-play:src/server/http/errors.ts:1`
- **`readOwnerId`**: imports `cookies` from `next/headers`. `era-play:src/server/sessions/owner.ts:1,27-29`
- **Generated route types**:
  - Route handlers type `params` by hand. A comment explains that `tsc --noEmit` runs before `next build` generates the types. `era-play:src/app/api/sessions/[id]/route.ts:5-7`
  - The root layout does use the generated global `LayoutProps<"/">`. `era-play:src/app/layout.tsx:20`
  - `tsconfig` includes `.next/types/**/*.ts` and `.next/dev/types/**/*.ts`. `era-play:tsconfig.json:29-30`
- **`verify` order**: `lint && typecheck && test && build`. `era-play:package.json:18`

## Behaviour

- **Create order**:
  1. Validate the body (`invalid_input`).
  2. Check the rate limit: `rate_limited` when at least 10 stories were created in the last 24 h.
  3. Call the model: `unknown_leader` when the name is not recognized.
  4. Insert the story with status `choosing`.

  So an invalid name is refused before the rate limit. Creation is not deduplicated. `era-play:src/server/sessions/service.ts:67-86`, `era-play:src/server/sessions/rules.ts:5`
- **List**: returns `[]` when there is no owner cookie. Otherwise it returns at most `LIST_LIMIT = 20` rows ordered by `updatedAt` desc. Its only possible error is `internal`; it never answers `not_found`. `era-play:src/server/sessions/service.ts:88-95`, `era-play:src/server/sessions/store.ts:76-83`, `era-play:src/server/sessions/rules.ts:6`
- **Not found**: `loadStory` throws `not_found` in three cases:
  - there is no owner cookie;
  - the id is not a UUID (so `/s/123` gets 404);
  - the story belongs to another owner.

  It runs before body parsing in choose and decisions, so a bad id with a bad body gets 404, not 400. `era-play:src/server/sessions/service.ts:40,49-58,112-113,147-148`
- **Choose**:
  - An index >= `turningPoints.length` gets `invalid_input` in every status.
  - In `choosing`, the opening is generated.
  - Otherwise, the same index returns the current story (idempotent) and another index gets `conflict`.

  `era-play:src/server/sessions/rules.ts:30-34`, `era-play:src/server/sessions/service.ts:115-118`
- **Decision**:
  - The story is not `active`/`finished`, or the turn does not exist: `conflict`.
  - The turn already holds a decision: an equal one (trimmed) returns the current story; a different one gets `conflict`.
  - The turn is not the last turn, or the story is not active: `conflict`.
  - Otherwise the next turn is generated, and decision index 2 finishes the story.

  `era-play:src/server/sessions/rules.ts:37-51`
- **Retry after a lost response**:
  - Resending the same `turnIndex` and decision after the turn was stored returns `200` with the stored story and no new turn. Comparison is on the trimmed value, because the schema trims before `planDecision`.
  - Resending the same choice gets `current`.

  `era-play:src/server/sessions/service.ts:148-152,113-118`
- **Concurrent writes**:
  - The store uses one atomic `db().batch`. A unique violation becomes `lost_race`.
  - The service then reloads and re-plans: `current` gives `200`, anything else gives `conflict`.

  So of two different decisions for the same turn, one gets `200` and the other `409`. `era-play:src/server/sessions/store.ts:41-49,99-129`, `era-play:src/server/sessions/service.ts:125-137,163-177`
- **`updatedAt` changes**:
  - `startStory` sets it on choose.
  - `recordDecision` sets it on every decision.
  - Create sets it to the creation time.

  This makes the list order "most recently played first". `era-play:src/server/sessions/store.ts:60-73,104,125`
- **LLM latency**: each model attempt has a 15,000 ms timeout (`ATTEMPT_TIMEOUT_MS`). When all models fail, the response is `LlmUnavailableError` → `503 llm_unavailable`, and nothing is stored. `era-play:src/server/llm/fallback.ts:12,31`, `era-play:src/server/http/errors.ts:34-36`
- **Unexpected errors**: `internal` 500, with the error logged on the server and no details in the body. `era-play:src/server/http/errors.ts:37-38`
- **Non-JSON request body**: `readJson` returns `undefined`, which leads to `invalid_input`. `era-play:src/server/http/errors.ts:42-48`
- **Responses without the API's body**: Next answers an unexported method (405) or an unknown path under `/api/sessions/` with its own response, not the `{ error }` body. This was noted in the game-sessions review. `era-play:openspec/changes/game-sessions/review/spec-round-4.json:13`
- **Owner cookie**: `httpOnly`, `sameSite: "lax"`, `path: "/"`, one year, `secure` on https. Client JS cannot read it. `era-play:src/server/sessions/owner.ts:15-23`
- **Next config**: `cacheComponents: true` and `partialPrefetching: true`. `era-play:next.config.ts:5-6`
- **Next docs on params with Cache Components**: without `generateStaticParams`, params are runtime data and must be read under `<Suspense>`. The docs show `use(params)` in a client component. `era-play:node_modules/next/dist/docs/app/api-reference/file-conventions/dynamic-routes.md:151-163,61`
- **Lint rules**:
  - ESLint uses `eslint-config-next` core-web-vitals + typescript. `era-play:eslint.config.mjs:2-7`
  - That config spreads `eslint-plugin-react-hooks` `configs.recommended.rules`, with plugin version 7.1.1. `era-play:node_modules/eslint-config-next/dist/index.js:171`, `era-play:node_modules/eslint-plugin-react-hooks/package.json:4`
  - In that version `set-state-in-effect` (synchronous `setState` in an effect) is in the Recommended preset. `era-play:node_modules/eslint-plugin-react-hooks/cjs/eslint-plugin-react-hooks.production.js:18132-18136`
  - The README also lists a `react-hooks/refs` rule. `era-play:node_modules/eslint-plugin-react-hooks/README.md:82-83`
- **Vitest**: `environment: "node"` and `include: ["src/**/*.test.ts"]`, so `.tsx` tests and DOM tests would not run. `era-play:vitest.config.mts:9-10`
- **Styling base**: `globals.css` defines `--background` and `--foreground`, with a `prefers-color-scheme: dark` override and `@theme inline` colour tokens. `era-play:src/app/globals.css:3-20`

## Impact

- **`src/app/page.tsx`** (to be rewritten): it is a Next route entry, and no source file imports it. A text search for `app/page` outside `node_modules`/`.next`/this change finds nothing. `era-play:src/app/page.tsx:1-11`
- **New `src/app/s/[id]/page.tsx` and `src/client/*`**: no existing file, so nothing depends on them yet. The `src/` file list has no `src/client/` and no `src/app/s/`.
- **Server modules the change reads**: `src/server/sessions/rules.ts`, `src/server/http/errors.ts` and `src/server/story/rules.ts` are imported by type or for constants only. None of them is changed.
- **`docs/spec.md` §9** (to be updated): it already describes static shells, client components, one data path, pending states, readable messages with retry, and the phone layout. `era-play:docs/spec.md:127-134`
- **`README.md` Layout block**: lists `src/app/` and the `src/server/*` folders; it has no `src/client/`. `era-play:README.md:39-51`
- **`README.md` "How the results were verified"**: holds the game-sessions and smoke-run entries. `era-play:README.md:61-75`
- **`CLAUDE.md` Layout block**: lists `src/app/` and the `src/server/*` folders; it has no `src/client/`. `era-play:CLAUDE.md` (Layout section)

## Already true

- **Title and introduction** (spec "New browser", design decision 10): the home page renders the title and introduction. It uses `max-w-2xl`, `px-6` and the `zinc-600`/`dark:zinc-400` classes. `era-play:src/app/page.tsx:3-8`
- **Server-side limits** that the client checks must mirror: 2-80 for the name and 1-600 for the decision, both counted after trim. `era-play:src/server/story/rules.ts:40-41`
- **Idempotent retry**: the spec scenario "Connection lost after the turn was stored" (the next turn is shown once) is guaranteed by the server's `current` plan. `era-play:src/server/sessions/rules.ts:46-47`
- **Tab conflict**: the spec scenario "Story advanced in another tab" gets `409 conflict` when the decisions differ. When the decisions are identical, it gets `200` with the current story. `era-play:src/server/sessions/rules.ts:46-47`
- **List order** (spec "in the order returned … most recently updated first"): ordering is server-side, `updatedAt` desc. `era-play:src/server/sessions/store.ts:81`
- **Malformed id**: the spec scenario "Malformed id" → `404 not_found` is guaranteed by the server's UUID check. `era-play:src/server/sessions/service.ts:54`
- **Other browser**: the spec scenario "Another browser opens the link" → `404 not_found` (no cookie, or another owner). `era-play:src/server/sessions/service.ts:54-56`
- **Nothing on the UI side** (pages, client components, the `/s/[id]` route) exists yet.
