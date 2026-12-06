<!-- requirements-hash: a992871e10d6 -->

# Spec grounding: game-sessions

## Projects

- **era-play** (own project): not indexed in `codesearch-mcp` (`list_projects` lists arbook-backend, fix-flow-*, micros-learning, RAG, twenty only). All facts below come from reading the files on disk and text search; citations are `era-play:<file>:<line>`.
- **Related projects:** none. The proposal and design name only in-repo modules (`story-generation`, `llm-fallback`) and libraries. Library facts are cited from `node_modules` (`next` 16.5.0, `drizzle-orm` ^0.45.4, `@neondatabase/serverless` ^1.2.2, `zod` ^4.6.7; era-play:package.json:20-29).
- `story-generation` is not archived: `openspec/specs/` does not exist; its specs are still under `openspec/changes/story-generation/specs/`.

## Contract

Generators (`src/server/story/generate.ts`)
- `suggestTurningPoints(leaderName: string, chain?: ChainModel[]): Promise<TurningPointsResult>`; result `{ recognized: false }` or `{ recognized: true, leader: { name, role }, turningPoints, generation: { model, inputTokens, outputTokens } }`. era-play:src/server/story/generate.ts:24-31, 68-92
- It parses `leaderName` with `typedNameSchema` via `parseInput` before building the chain, so the trimmed name reaches the prompt and an invalid name throws `StoryInputError` with no model call. era-play:src/server/story/generate.ts:72-73
- `chain ?? modelChain()`: when no chain is passed, the real chain is built inside the generator. era-play:src/server/story/generate.ts:75, 99, 108
- `writeOpening(input: OpeningInput, chain?)` and `writeContinuation(input: ContinuationInput, chain?)` both return `NarrativeResult = { narrative: string; generation: Generation }`. era-play:src/server/story/generate.ts:33, 94-109
- `OpeningInput = { leader: { name, role }, turningPoint: { title, year, summary } }`; `ContinuationInput` adds `turns: Turn[]` with 1 to `DECISIONS_PER_STORY` entries, each `{ narrative, decision }` where `decision` is required (`decisionSchema`, 1-600). era-play:src/server/story/rules.ts:55-69
- `writeContinuation` picks the epilogue prompt when `turns.length === DECISIONS_PER_STORY` (3), the continuation prompt otherwise. era-play:src/server/story/prompts.ts:76

Limits and schemas (`src/server/story/rules.ts`)
- `TYPED_NAME_MIN = 2`, `LEADER_NAME_MAX = 80`, `DECISION_MAX = 600`, `NARRATIVE_MIN = 300`, `NARRATIVE_MAX = 2_000`, `DECISIONS_PER_STORY = 3`. era-play:src/server/story/rules.ts:3-12
- `typedNameSchema = text(2, 80)`, `decisionSchema = text(1, 600)`: `z.string().trim()` then a length refine counting UTF-16 code units. era-play:src/server/story/rules.ts:23-29, 40-41
- `turningPointSchema.year`: integer, `>= 1700`, `<=` the current UTC year at validation time; numeric strings are coerced. era-play:src/server/story/rules.ts:31-38, 49-53
- `turningPointsAnswerSchema` (recognized branch): `turningPoints` array `.min(1).max(3)`. era-play:src/server/story/rules.ts:71-79
- `TurningPoint`, `Leader`, `Turn`, `OpeningInput`, `ContinuationInput` types are exported, inferred from the schemas. era-play:src/server/story/rules.ts:81-86
- `StoryInputError extends Error` (name `"StoryInputError"`), thrown by `parseInput` with the joined issue messages. era-play:src/server/story/rules.ts:15-20, 88-98

LLM fallback (`src/server/llm/fallback.ts`)
- `LlmUnavailableError extends Error` with `readonly failures: Failure[]`, name `"LlmUnavailableError"`, message lists the models and failure kinds. era-play:src/server/llm/fallback.ts:31-38
- `generateWithFallback` throws a plain `Error("model chain is empty")` for an empty chain. era-play:src/server/llm/fallback.ts:93
- `ATTEMPT_TIMEOUT_MS = 15_000`, one attempt per model, SDK retries off. era-play:src/server/llm/fallback.ts:12, 96-105
- `modelChain()` throws plain `Error("LLM_MODELS is not set")` or `"<KEY> is not set but LLM_MODELS uses …"`. era-play:src/server/llm/models.ts:25-45

Database (`src/server/db/`)
- `schema.ts` is `export {};` — no tables. era-play:src/server/db/schema.ts:1
- `db()` builds `drizzle({ client: neon(url), schema })` from `drizzle-orm/neon-http`, cached; throws plain `Error("DATABASE_URL is not set")` when the variable is missing. era-play:src/server/db/client.ts:1-22
- `DATABASE_URL` is `z.url().optional()` in the env schema. era-play:src/server/env.ts:4
- drizzle-kit config: `schema: "./src/server/db/schema.ts"`, `out: "./drizzle"`, loads `.env.local` when present. era-play:drizzle.config.ts:4-10
- No `drizzle/` folder exists yet (glob found none); `.gitignore` does not ignore it. era-play:.gitignore:33-42

Drizzle / Neon library behaviour
- neon-http `batch(queries)` sends all built queries through `client.transaction(builtQueries, queryConfig)` — one non-interactive transaction; errors are not wrapped by Drizzle on this path. node_modules/drizzle-orm/neon-http/session.js:117-133
- neon-http `transaction()` throws `"No transactions support in neon-http driver"`. node_modules/drizzle-orm/neon-http/session.js:151-153
- Single prepared queries go through `queryWithCache`, which wraps every failure as `new DrizzleQueryError(query, params, cause)`. node_modules/drizzle-orm/pg-core/session.js:38-99
- `DrizzleQueryError extends Error` with `query`, `params`, `cause`. node_modules/drizzle-orm/errors.js:10-20
- `NeonDbError extends Error` carries `code: string | undefined` (Postgres SQLSTATE), `constraint`, `sourceError`. node_modules/@neondatabase/serverless/index.d.mts:834-854

Zod `z.uuid()`
- Default regex requires version nibble `[1-8]` and variant `[89ab]`, or the nil/max UUID. `crypto.randomUUID()` and Postgres `gen_random_uuid()` produce v4 and pass. node_modules/zod/v4/core/regexes.js:25-29

Next.js 16.5 (Route Handlers, cookies)
- Dynamic segment `params` is a `Promise<{ … }>`; `await params`. node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:87-103
- `RouteContext<'/route'>` is global only after type generation (`next dev`, `next build`, `next typegen`). node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:105-122
- `(await cookies()).set(name, value, options)` works in Route Handlers; options include `maxAge` (seconds), `secure`, `httpOnly`, `sameSite: 'lax'`. node_modules/next/dist/docs/app/api-reference/functions/cookies.md:6, 52-57, 154
- With Cache Components, `GET` handlers run at request time by default and stop prerendering when they touch `cookies()`, request properties (including `req.url`), DB queries or `connection()`. node_modules/next/dist/docs/app/getting-started/route-handlers.md:91, 126
- Cache Components forbids the `dynamic`, `dynamicParams`, `revalidate`, `fetchCache`, `runtime` exports. node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:697
- `cacheComponents: true` is set. era-play:next.config.ts:5

Names the design introduces that do not exist yet
- `src/server/sessions/` (`rules.ts`, `owner.ts`, `store.ts`, `service.ts`, `testing.ts`), `src/server/http/errors.ts`, `src/app/api/sessions/**`, `ApiError`, `toErrorResponse`, `readJson`, `planChoice`, `planDecision`, `toStoryDto`, `toSummaryDto`, `SessionStore`, `isUniqueViolation`, `parseOwnerId`, `readOwnerId`, `issueOwnerId`, `setOwnerCookie`, `RATE_LIMIT_PER_DAY`, `LIST_LIMIT`: none present (glob of `src/**`).

## Behaviour

- Trimming: `typedNameSchema` trims before the length check, and `suggestTurningPoints` passes the trimmed value to `buildTurningPointsPrompt`, so `"  tim cook "` reaches the model as `tim cook`. era-play:src/server/story/rules.ts:23-29; era-play:src/server/story/generate.ts:72-73
- Canonical name: on `recognized: true` the returned `leader.name`/`role` are the model's `name`/`role`, not the typed name. era-play:src/server/story/generate.ts:86-90
- Unknown leader is a successful call returning `{ recognized: false }` with no `generation` (no model or token counts). era-play:src/server/story/generate.ts:85
- Generators re-validate every input (leader, turning point, narratives 300-2,000, decisions 1-600) and throw `StoryInputError` before any model call on a violation. era-play:src/server/story/generate.ts:98, 107
- Narrative output is accepted only with `finishReason === "stop"` and 300-2,000 characters after trim. era-play:src/server/story/generate.ts:39-46; era-play:src/server/story/rules.ts:42
- Turning-point year upper bound is evaluated at parse time, so a stored point is re-checked against the current year when passed to `writeOpening`/`writeContinuation`. era-play:src/server/story/rules.ts:37
- Whole-chain failure throws `LlmUnavailableError`; per-attempt failures are logged with `console.warn`, model and kind. era-play:src/server/llm/fallback.ts:120-129
- Missing LLM configuration surfaces as a plain `Error` from `modelChain()` inside the generator call (not `LlmUnavailableError`). era-play:src/server/llm/models.ts:27, 38-42
- Missing `DATABASE_URL` surfaces as a plain `Error` from `db()`. era-play:src/server/db/client.ts:18
- Existing route pattern: `/api/health` calls `await connection()` first and returns `Response.json(...)`. era-play:src/app/api/health/route.ts:32-43
- `docs/spec.md` already says 1-3 turning points in sections 2, 5 and 8. era-play:docs/spec.md:14, 53, 106
- `docs/spec.md` section 7 error table lists six codes (no `internal`), says `rate_limited` is "Owner created more than 10 sessions in 24 hours", and says nothing about non-UUID ids. era-play:docs/spec.md:89-96
- `docs/spec.md` section 6: cookie is httpOnly, `SameSite=Lax`, random uuid, one year; no mention of `Secure` or `Path`. era-play:docs/spec.md:73
- `docs/spec.md` section 5 says decision, next turn and session update happen in one `db().batch`, PK prevents duplicate turns. era-play:docs/spec.md:69
- Tests: Vitest, node environment, `src/**/*.test.ts`, `@` alias to `src`. era-play:vitest.config.mts:4-11. Existing fake-model helper `fakeModel(id, doGenerate)` returns a `ChainModel` backed by `MockLanguageModelV4`. era-play:src/server/llm/testing.ts:31-40

## Impact

- `src/server/db/schema.ts` (filled in): imported by `src/server/db/client.ts` (`import * as schema`, era-play:src/server/db/client.ts:4) and referenced by path in `drizzle.config.ts` (era-play:drizzle.config.ts:8). Transitively, `db()` is used by `src/app/api/health/route.ts` (era-play:src/app/api/health/route.ts:3, 13). The `Db` type changes shape (schema-aware query API); no other importer found by text search.
- No existing export is removed or renamed; all other new modules are additions.
- Docs touched by task 5.3: `CLAUDE.md` layout (no `src/server/sessions/` or `src/server/http/` entries; era-play:CLAUDE.md layout block), `README.md` layout (era-play:README.md:42-47) and its section "How the results were verified" (era-play:README.md:59), `docs/spec.md` section 7 (era-play:docs/spec.md:77-98).
- `package.json` already has `db:generate`, `db:migrate`, `db:push`, `db:studio` scripts and `drizzle-kit`. era-play:package.json:14-17, 36

## Already true

- Leader name 2-80 chars after trim and decision 1-600 chars after trim are already defined as reusable schemas (`typedNameSchema`, `decisionSchema`). era-play:src/server/story/rules.ts:40-41
- "1-3 turning points" is already enforced on the model answer. era-play:src/server/story/rules.ts:77
- "Third decision ends the story with the epilogue" is already the generator's behaviour for 3 turns. era-play:src/server/story/prompts.ts:76
- "No model is called" for an invalid leader name holds already inside `suggestTurningPoints` (it throws `StoryInputError` first), though the spec's `400 invalid_input` mapping does not exist yet. era-play:src/server/story/generate.ts:72
- `LlmUnavailableError` is the distinct whole-chain-failure error the 503 mapping relies on. era-play:src/server/llm/fallback.ts:31-38, 129
- `docs/spec.md` already states 1-3 turning points (sections 2, 5, 8). era-play:docs/spec.md:14, 53, 106
- None of the game-sessions or anonymous-owner Requirements are implemented: no tables, routes, cookie or sessions module exist.
