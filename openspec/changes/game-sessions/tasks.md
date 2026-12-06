# Tasks

## 1. Schema and migration

- [ ] 1.1 Define `sessions` and `turns` in `src/server/db/schema.ts` as in design decision 2 (columns, defaults, check constraints, `(owner_id, updated_at desc)` index, `(session_id, idx)` primary key, cascade delete, `turning_points` typed as `TurningPoint[]`); verify `npm run typecheck` passes
- [ ] 1.2 Run `npm run db:generate` and review the SQL; verify `drizzle/0000_*.sql` creates both tables with every check constraint, the index, the primary key and the foreign key, and commit `drizzle/`
- [ ] 1.3 Apply the migration with `npm run db:migrate` to the database in `.env.local`; verify `GET /api/health` reports `db: "ok"` and the two tables exist (`\dt` or Drizzle Studio)

## 2. Pure session rules

- [ ] 2.1 Add `src/server/sessions/rules.ts` with the request schemas (`leaderName` via `typedNameSchema`; `pointIndex` and `turnIndex` as non-negative integers; `decision` via `decisionSchema`), `RATE_LIMIT_PER_DAY = 10` and `LIST_LIMIT = 20`; verify with `rules.test.ts` that a trimmed name is accepted, a 1-character name, a string `pointIndex`, `-1`, `1.5` and a 601-character or blank decision are rejected, and that unknown extra fields are ignored
- [ ] 2.2 Add `planChoice` (design decision 4); verify with unit tests: `choosing` + valid index → `generate`; index equal to `turningPoints.length` → `invalid` on a `choosing` and on a `finished` story; `active` or `finished` with the recorded index → `current`; with another valid index → `conflict`
- [ ] 2.3 Add `planDecision`; verify with unit tests: `choosing` → `conflict`; `active` with 1 turn and `turnIndex` 0 → `generate` with `finishes: false`; with 3 turns and `turnIndex` 2 → `generate` with `finishes: true`; a decided turn with the same text → `current` (also on a `finished` story for turn 2); a decided turn with different text → `conflict`; `turnIndex` past the last turn → `conflict`; `turnIndex` 3 on a finished story → `conflict`
- [ ] 2.4 Add `toStoryDto` and `toSummaryDto`; verify with unit tests that timestamps are ISO strings, `model` is absent, turns are ordered by index with `decision: null` where unset, and a summary has `turningPoint: null` while `choosing` and the chosen point's `title` and `year` otherwise

## 3. HTTP errors and owner cookie

- [ ] 3.1 Add `src/server/http/errors.ts` with `ApiError`, the code → status table and `toErrorResponse` (design decision 8), plus `readJson(request)`; verify with `errors.test.ts` that each of the seven codes gives its status and the `{ error: { code, message } }` body, `LlmUnavailableError` gives 503 `llm_unavailable`, `StoryInputError` and a plain `Error("secret detail")` give 500 `internal` whose body does not contain "secret detail", and `readJson` returns `undefined` for `leaderName=Tim` and the parsed object for a JSON body
- [ ] 3.2 Add `src/server/sessions/owner.ts` (design decision 3) with a pure `parseOwnerId(value)` and the cookie options builder; verify with unit tests that a UUID is returned, `not-a-uuid`, an empty string and `undefined` give `null`, and the options are `httpOnly`, `sameSite: "lax"`, `path: "/"`, `maxAge: 31_536_000`, with `secure` true only for an `https:` URL

## 4. Data access and service

- [ ] 4.1 Add `src/server/sessions/store.ts`: the `SessionStore` interface (`countCreatedSince`, `insertSession`, `listByOwner`, `findForOwner`, `startStory`, `recordDecision`) and its Drizzle implementation with the batches from design decision 5, returning `"stored" | "lost_race"` on a `23505` anywhere in the `cause` chain; add a pure `isUniqueViolation(error)` and verify with unit tests on a bare `{ code: "23505" }`, the same wrapped as `cause` of an `Error`, and a `23503` error (false)
- [ ] 4.2 Add an in-memory `SessionStore` for tests (`src/server/sessions/testing.ts`) that enforces the `(session_id, idx)` uniqueness and the all-or-nothing batch, and can be told to make the next write lose a race; verify through the service tests below
- [ ] 4.3 Implement `createSession` and `listSessions` in `src/server/sessions/service.ts` with injectable `deps`; verify with `service.test.ts`: a recognized leader is stored in `choosing` and returned; an unknown leader throws `unknown_leader` and stores nothing; `LlmUnavailableError` propagates and stores nothing; an owner with 10 sessions created in the last 24 h gets `rate_limited` with no generator call, and with 10 older sessions succeeds; an invalid name or an `undefined` body throws `invalid_input` with no generator call, also for an owner at the rate limit; listing returns at most 20, most recently updated first, only the owner's, and `[]` for a `null` owner without a store call
- [ ] 4.4 Implement `getSession` and `chooseTurningPoint`; verify with service tests: another owner's id, a `null` owner and the id `123` each throw `not_found` with no store write or generator call, also when the body is invalid or `undefined`; a first choice stores turn 0 and returns `active`; a repeated same choice returns the story with no generator call; a different choice throws `conflict`; an out-of-range index throws `invalid_input`; `LlmUnavailableError` leaves the stored story unchanged; a lost race on the same index returns the winner's story and on a different index throws `conflict`
- [ ] 4.5 Implement `submitDecision`; verify with service tests: another owner's id, a `null` owner and the id `123` each throw `not_found` with no store write or generator call, also when the body is invalid or `undefined`; the decision is stored trimmed and the generator receives all turns with the new decision on the last; the third decision stores turn 3 and returns `finished`; a repeated same decision (including on a finished story) returns the story with no generator call; a different decision for a decided turn, a decision before choosing and `turnIndex` 3 on a finished story throw `conflict`; `LlmUnavailableError` leaves the last turn undecided and an identical retry then succeeds; a lost race with the same decision returns the winner's story with exactly one stored next turn; a lost race with a different decision throws `conflict`; a lost race whose re-plan still returns `generate` (the fake store loses without a winner) throws a non-`ApiError` (500 `internal`) after exactly one generator call; `turnIndex: -1` throws `invalid_input` with no generator call

## 5. Route Handlers

- [ ] 5.1 Add `src/app/api/sessions/route.ts` (`POST`, `GET`): `POST` reads the owner, issues one if absent, calls `createSession`, sets the cookie only for a newly issued owner on `201`; `GET` returns `{ sessions }`; verify `npm run typecheck` and `npm run lint` pass and each handler is a parse-call-respond block inside one `try`/`toErrorResponse`
- [ ] 5.2 Add `src/app/api/sessions/[id]/route.ts` (`GET`), `[id]/choose/route.ts` and `[id]/decisions/route.ts` (`POST`), awaiting `ctx.params`; verify `npm run build` succeeds and lists the four routes as dynamic
- [ ] 5.3 Update the layout in `CLAUDE.md` and `README.md` (add `src/server/sessions/`, `src/server/http/`, `drizzle/` contents) and `docs/spec.md` section 7 (the `rate_limited` row reworded to "refused when 10 stories were already created in the last 24 hours", the `internal` 500 code and the non-UUID id → 404 rule); verify every listed path exists and section 7 matches `specs/game-sessions/spec.md`

## 6. Integration

- [ ] 6.1 Run `npm run verify` (lint, typecheck, tests, build) and fix anything it reports; verify it exits with code 0
- [ ] 6.2 Manual pass against Neon with `npm run dev` and `curl -c/-b` cookie jars: create a story (cookie set), list, choose, three decisions to `finished`, a repeated decision (200, no new turn), a second cookie jar reading the story (404), an unknown name (422, no cookie), a decision on a finished story (409); a second create with the existing cookie jar (201, no `Set-Cookie`); a create with `era_owner=not-a-uuid` (201, `Set-Cookie` with a new UUID); a read by id with `era_owner=not-a-uuid` (404); a list without a cookie (empty list, no `Set-Cookie`); two decisions for the same turn sent in parallel store one turn; verify each response code and body matches the spec and record the run in the README section "How the results were verified"

## Workflow follow-up

- Review the specs with `/aleks-tool:spec-review game-sessions` before implementation.
- Archive the change with `/opsx:archive game-sessions` once the tasks are done and reviewed.
