<!-- requirements-hash: 0cd6487b3638 -->

# Spec grounding: game-sessions

## Projects

- **era-play** (own project): not indexed in `codesearch-mcp` (`list_projects` lists arbook-backend, fix-flow-*, micros-learning, RAG, twenty only). All facts below come from reading files on disk and text search; citations are `era-play:<file>:<line>`.
- **Related projects:** none. The proposal and design name only in-repo modules (`story-generation`, `llm-fallback`) and libraries. Library facts are cited from `node_modules` (`next` 16.5.0, `drizzle-orm` ^0.45.4, `@neondatabase/serverless` ^1.2.2, `zod` ^4.6.7; era-play:package.json:20-29).
- `story-generation` is not archived: `openspec/specs/` holds only `.gitkeep`; its specs are under `openspec/changes/story-generation/specs/`.
- Code since the previous grounding: only docs commits (`ed2e8ac`, `f2eea8d`, `ac5fb13`, `832e382`); every code citation below was re-read.

## Contract

Generators (`src/server/story/generate.ts`)
- `suggestTurningPoints(leaderName: string, chain?: ChainModel[]): Promise<TurningPointsResult>`; result `{ recognized: false }` or `{ recognized: true, leader: { name, role }, turningPoints, generation: { model, inputTokens, outputTokens } }`. era-play:src/server/story/generate.ts:22-31, 68-92
- It parses `leaderName` with `typedNameSchema` via `parseInput` before building the chain, so the trimmed name reaches the prompt and an invalid name throws `StoryInputError` with no model call. era-play:src/server/story/generate.ts:72-73
- `chain ?? modelChain()`: with no chain passed, the real chain is built inside the generator (after input validation). era-play:src/server/story/generate.ts:75, 99, 108
- `writeOpening(input: OpeningInput, chain?)` and `writeContinuation(input: ContinuationInput, chain?)` both return `NarrativeResult = { narrative: string; generation: Generation }`. era-play:src/server/story/generate.ts:33, 94-109
- `OpeningInput = { leader: { name, role }, turningPoint: { title, year, summary } }`; `ContinuationInput` adds `turns: Turn[]` with 1 to `DECISIONS_PER_STORY` entries, each `{ narrative, decision }` where `decision` is required (`decisionSchema`, 1-600) — a turn with `decision: null` fails it. era-play:src/server/story/rules.ts:55-69
- `writeContinuation` picks the epilogue prompt when `turns.length === DECISIONS_PER_STORY` (3), the continuation prompt otherwise. era-play:src/server/story/prompts.ts:76

Limits and schemas (`src/server/story/rules.ts`)
- `TYPED_NAME_MIN = 2`, `LEADER_NAME_MAX = 80`, `LEADER_ROLE_MAX = 120`, `TURNING_POINT_TITLE_MAX = 120`, `TURNING_POINT_SUMMARY_MAX = 300`, `TURNING_POINT_YEAR_MIN = 1700`, `DECISION_MAX = 600`, `NARRATIVE_MIN = 300`, `NARRATIVE_MAX = 2_000`, `DECISIONS_PER_STORY = 3`. era-play:src/server/story/rules.ts:3-12
- `typedNameSchema = text(2, 80)`, `decisionSchema = text(1, 600)`: `z.string().trim()` then a length refine counting UTF-16 code units. Non-strings fail (`z.string()`). era-play:src/server/story/rules.ts:22-29, 40-41
- `turningPointSchema.year`: integer, `>= 1700`, `<=` current UTC year at validation time; numeric strings coerced. era-play:src/server/story/rules.ts:31-38, 49-53
- `turningPointsAnswerSchema` (recognized branch): `turningPoints` `.min(1).max(3)`. era-play:src/server/story/rules.ts:71-79
- `Leader`, `TurningPoint`, `Turn`, `OpeningInput`, `ContinuationInput` types exported, inferred from schemas. era-play:src/server/story/rules.ts:81-86
- `StoryInputError extends Error` (name `"StoryInputError"`), thrown by `parseInput` with joined issue messages. era-play:src/server/story/rules.ts:14-20, 88-98

LLM fallback (`src/server/llm/`)
- `LlmUnavailableError extends Error`, `readonly failures: Failure[]`, name `"LlmUnavailableError"`; message lists models and failure kinds. era-play:src/server/llm/fallback.ts:31-38
- `generateWithFallback` throws plain `Error("model chain is empty")` for an empty chain. era-play:src/server/llm/fallback.ts:93
- `ATTEMPT_TIMEOUT_MS = 15_000`, one attempt per model, `maxRetries: 0`. era-play:src/server/llm/fallback.ts:12, 96-106
- `modelChain()` throws plain `Error("LLM_MODELS is not set")` or `"<KEY> is not set but LLM_MODELS uses …"`. era-play:src/server/llm/models.ts:25-45

Database (`src/server/db/`)
- `schema.ts` is `export {};` — no tables. era-play:src/server/db/schema.ts:1
- `db()` builds `drizzle({ client: neon(url), schema })` from `drizzle-orm/neon-http`, cached; throws plain `Error("DATABASE_URL is not set")` when missing. era-play:src/server/db/client.ts:1-22
- `DATABASE_URL` is `z.url().optional()`. era-play:src/server/env.ts:4
- drizzle-kit config: schema `./src/server/db/schema.ts`, out `./drizzle`, loads `.env.local`. era-play:drizzle.config.ts:4-10
- No `drizzle/` folder exists yet (glob found none).

Drizzle / Neon library behaviour
- neon-http `batch(queries)` sends all built queries through `client.transaction(builtQueries, queryConfig)` — one non-interactive transaction; errors on this path are not wrapped by Drizzle. node_modules/drizzle-orm/neon-http/session.js:117-133
- neon-http `transaction()` throws `"No transactions support in neon-http driver"`. node_modules/drizzle-orm/neon-http/session.js:151-153
- Single prepared queries go through `queryWithCache`, which wraps failures as `DrizzleQueryError(query, params, cause)`. node_modules/drizzle-orm/pg-core/session.js:38-99
- `DrizzleQueryError extends Error` with `query`, `params`, `cause`. node_modules/drizzle-orm/errors.js:10-20
- `NeonDbError extends Error` carries `code: string | undefined` (SQLSTATE), `constraint`, `sourceError`. node_modules/@neondatabase/serverless/index.d.mts:834-854

Zod v4
- `z.uuid()` regex requires version nibble `[1-8]` and variant `[89ab]` (or nil/max); `crypto.randomUUID()` and `gen_random_uuid()` (v4) pass. node_modules/zod/v4/core/regexes.js:21-30
- Plain `z.object` (no catchall) returns only known keys and raises no issue for extra keys; `unrecognized_keys` is raised only when the catchall is `never` (strict). node_modules/zod/v4/core/schemas.js:951-996, 1080-1083

Next.js 16.5 (Route Handlers, cookies)
- Dynamic segment `params` is a `Promise`; `await params`. node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:87-103
- `RouteContext<'/route'>` is global only after type generation (`next dev`, `next build`, `next typegen`). node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:105-122
- `request` in a Route Handler is a `NextRequest` (extends Web `Request`). node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:64. The docs say nothing about `request.url` protocol behind a proxy (no `x-forwarded-proto`/protocol mention in `functions/` docs besides cookie deletion).
- `(await cookies()).set(name, value, options)` works in Route Handlers; options `maxAge` (seconds), `secure`, `httpOnly`, `sameSite: 'lax'`. node_modules/next/dist/docs/app/api-reference/functions/cookies.md:6, 52-57, 154
- With Cache Components, `GET` handlers run at request time and stop prerendering on `cookies()`, request properties, DB queries or `connection()`. node_modules/next/dist/docs/app/getting-started/route-handlers.md:91, 126
- Cache Components forbids `dynamic`, `dynamicParams`, `revalidate`, `fetchCache`, `runtime` exports. node_modules/next/dist/docs/app/api-reference/file-conventions/route.md:697
- `cacheComponents: true`. era-play:next.config.ts:5

Names the design introduces that do not exist yet
- `src/server/sessions/` (`rules.ts`, `owner.ts`, `store.ts`, `service.ts`, `testing.ts`), `src/server/http/errors.ts`, `src/app/api/sessions/**`, `ApiError`, `toErrorResponse`, `readJson`, `planChoice`, `planDecision`, `toStoryDto`, `toSummaryDto`, `SessionStore`, `isUniqueViolation`, `parseOwnerId`, `readOwnerId`, `issueOwnerId`, `setOwnerCookie`, `RATE_LIMIT_PER_DAY`, `LIST_LIMIT`, `createSession`, `listSessions`, `getSession`, `chooseTurningPoint`, `submitDecision`: none present (glob of `src/**`).

## Behaviour

- Trimming: `typedNameSchema` trims before the length check; `suggestTurningPoints` passes the trimmed value to `buildTurningPointsPrompt`, so `"  tim cook "` reaches the model as `tim cook`. era-play:src/server/story/rules.ts:23-29; era-play:src/server/story/generate.ts:72-73
- Canonical name: on `recognized: true`, `leader.name`/`role` are the model's, not the typed name. era-play:src/server/story/generate.ts:86-90
- Unknown leader is a successful call returning `{ recognized: false }` with no `generation`. era-play:src/server/story/generate.ts:85
- Generators re-validate every input (leader, turning point incl. year, narratives 300-2,000, decisions 1-600) and throw `StoryInputError` before any model call. era-play:src/server/story/generate.ts:98, 107
- Narrative output accepted only on `finishReason === "stop"` and 300-2,000 chars after trim. era-play:src/server/story/generate.ts:38-46; era-play:src/server/story/rules.ts:42
- Turning-point year upper bound is evaluated at parse time, so stored points are re-checked against the current year when passed to `writeOpening`/`writeContinuation`. era-play:src/server/story/rules.ts:37
- Whole-chain failure throws `LlmUnavailableError`; each failed attempt logs `console.warn` with model and kind. era-play:src/server/llm/fallback.ts:120-129
- Missing LLM configuration surfaces as a plain `Error` from `modelChain()` inside the generator call, not `LlmUnavailableError`. era-play:src/server/llm/models.ts:27, 38-42
- Missing `DATABASE_URL` surfaces as a plain `Error` from `db()`. era-play:src/server/db/client.ts:18
- Existing route pattern: `/api/health` calls `await connection()` then `Response.json(...)`. era-play:src/app/api/health/route.ts:32-43
- `docs/spec.md` section 7 error table lists six codes (no `internal`), `rate_limited` "Owner created more than 10 sessions in 24 hours", nothing on non-UUID ids. era-play:docs/spec.md:89-96
- `docs/spec.md` section 6: cookie httpOnly, `SameSite=Lax`, random uuid, one year; no `Secure` or `Path`. era-play:docs/spec.md:73
- `docs/spec.md` section 5: decision, next turn and session update in one `db().batch`; PK prevents duplicate turns. era-play:docs/spec.md:69
- `docs/spec.md` section 4: `finished` allows no action (read-only). era-play:docs/spec.md:35-41
- Tests: Vitest, node environment, `src/**/*.test.ts`, `@` alias to `src`. era-play:vitest.config.mts:6-10. Existing fake-model helper `fakeModel(...)`. era-play:src/server/llm/testing.ts:31

## Impact

- `src/server/db/schema.ts` (filled in): imported by `src/server/db/client.ts` (`import * as schema`, era-play:src/server/db/client.ts:4) and referenced by path in `drizzle.config.ts` (era-play:drizzle.config.ts:8). Transitively `db()` is used by `src/app/api/health/route.ts` (era-play:src/app/api/health/route.ts:3, 13). The `Db` type gains the schema-aware query API; no other importer found by text search.
- No existing export is removed or renamed; all other modules are additions.
- Docs touched by task 5.3: `CLAUDE.md` layout (no `src/server/sessions/` or `src/server/http/` entries; era-play:CLAUDE.md:29-35), `README.md` layout (era-play:README.md:43-47) and section "How the results were verified" (era-play:README.md:59), `docs/spec.md` section 7 (era-play:docs/spec.md:77-98).
- `package.json` already has `db:generate`, `db:migrate`, `db:push`, `db:studio` and `drizzle-kit`. era-play:package.json:14-17, 36

## Already true

- Leader name 2-80 chars after trim and decision 1-600 chars after trim exist as reusable schemas (`typedNameSchema`, `decisionSchema`). era-play:src/server/story/rules.ts:40-41
- "1-3 turning points" is enforced on the model answer. era-play:src/server/story/rules.ts:77
- "Third decision ends the story with the epilogue" is the generator's behaviour for 3 turns. era-play:src/server/story/prompts.ts:76
- "No model is called" for an invalid leader name already holds inside `suggestTurningPoints` (throws `StoryInputError` first); the `400 invalid_input` mapping does not exist yet. era-play:src/server/story/generate.ts:72
- `LlmUnavailableError` is the distinct whole-chain-failure error the 503 mapping relies on. era-play:src/server/llm/fallback.ts:31-38, 129
- "Body fields other than those an endpoint names SHALL be ignored" matches default `z.object` behaviour. node_modules/zod/v4/core/schemas.js:1080-1082
- None of the game-sessions or anonymous-owner Requirements are implemented: no tables, routes, cookie or sessions module exist.
