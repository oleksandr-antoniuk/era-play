# Design

## Context

From `story-generation` the app has `suggestTurningPoints`, `writeOpening` and `writeContinuation` (`src/server/story/generate.ts`), which validate their own input, throw `StoryInputError` before any model call, and throw `LlmUnavailableError` when the chain fails. `src/server/story/rules.ts` exports the limits and Zod schemas (`typedNameSchema`, `decisionSchema`, `DECISIONS_PER_STORY`, …). The database layer is a stub: `db()` returns a Drizzle `neon-http` client and `schema.ts` is empty, with no `drizzle/` folder yet.

Constraints that shape this design:

- `neon-http` has no interactive transactions. `db().batch([...])` runs its statements in one non-interactive transaction: all or nothing, but a statement cannot see the result of an earlier one and decide.
- With Cache Components, a Route Handler that calls `cookies()` runs at request time; `GET` handlers here read cookies, so none is prerendered. `context.params` is a promise. Cookies are set with `(await cookies()).set(...)` inside the handler.
- Requests wait for the model: up to three models × 15 s in the worst case, well inside the 300 s Vercel Hobby limit.

## Goals / Non-Goals

**Goals:**

- All game rules (which action is allowed, what is a repeat, what the next state is) as pure functions with unit tests.
- An orchestration layer that is testable with a fake data store and fake generators, so idempotency, "nothing saved on failure" and lost races are covered without a database.
- Route Handlers of a few lines each.

**Non-Goals:**

- Locking or queuing to prevent two concurrent model calls for one story. The write is protected; the extra call only costs quota.
- A repository abstraction beyond what these five endpoints need.

## Decisions

### 1. Module layout

```
src/server/db/schema.ts        sessions, turns
src/server/sessions/rules.ts   pure: request schemas, planChoice, planDecision, DTO mappers, limits
src/server/sessions/owner.ts   owner cookie: read (UUID check), issue, setOwnerCookie(ownerId, requestUrl)
src/server/sessions/store.ts   data access on db(): the SessionStore interface and its Drizzle implementation
src/server/sessions/service.ts createSession, listSessions, getSession, chooseTurningPoint, submitDecision
src/server/http/errors.ts      ApiError, error codes → status, toErrorResponse(error)
src/app/api/sessions/...       route.ts files
```

Service functions take an optional `deps = { store, generators, now }` defaulting to the real ones, the same pattern as the generators' optional `chain`. Tests pass an in-memory `SessionStore` and fake generators.

*Alternative considered:* putting state checks inside SQL `where` clauses only. Correct but untestable without a database, and the error a client gets (409 vs 200) would depend on which statement matched.

### 2. Schema and migration

```
sessions
  id                  uuid pk default gen_random_uuid()
  owner_id            uuid not null
  leader_name         text not null
  leader_role         text not null
  turning_points      jsonb not null              -- [{ title, year, summary }], 1-3
  chosen_point_index  smallint null  check (chosen_point_index between 0 and 2)
  status              text not null  check (status in ('choosing','active','finished'))
  created_at          timestamptz not null default now()
  updated_at          timestamptz not null default now()
  index sessions_owner_updated_idx on (owner_id, updated_at desc)

turns
  session_id  uuid not null references sessions(id) on delete cascade
  idx         smallint not null check (idx between 0 and 3)
  narrative   text not null
  decision    text null
  model       text not null
  created_at  timestamptz not null default now()
  primary key (session_id, idx)
```

`turning_points` is typed in Drizzle with `$type<TurningPoint[]>()`; data read back is trusted as written by this code. `updated_at` is set explicitly by every write (no trigger). The single index serves both the list (`owner_id` + order by `updated_at`) and the rate-limit count (`owner_id`, then a filter on `created_at` over at most a few dozen rows).

Migration: `npm run db:generate` creates `drizzle/0000_*.sql` (committed); `npm run db:migrate` applies it to the Neon database from `.env.local`. This is the first migration, so there is nothing to migrate from and rollback is dropping both tables.

### 3. Owner cookie

`owner.ts`:

- `readOwnerId(): Promise<string | null>` — `(await cookies()).get("era_owner")`, returned only if it matches the UUID pattern (`z.uuid()`), else `null`.
- `issueOwnerId(): string` — `crypto.randomUUID()`.
- `setOwnerCookie(ownerId, requestUrl)` — `HttpOnly`, `SameSite=Lax`, `Path=/`, `maxAge` 31,536,000, built by `ownerCookieOptions(requestUrl)`. The route passes `request.url`; `ownerCookieOptions` derives `secure` as `new URL(requestUrl).protocol === "https:"`, so `next dev` on plain HTTP works in every browser without reading `NODE_ENV`.

`POST /api/sessions` uses `readOwnerId() ?? issueOwnerId()` and sets the cookie only when the id was newly issued and the service returned a stored story. Other routes with `null` owner: list returns `[]` without a query; the others return 404 without a query.

### 4. Pure state rules

```ts
planChoice(session, pointIndex):
  | { kind: "generate" }            // status choosing, index valid
  | { kind: "current" }             // not choosing, same index → return story as is
  | { kind: "invalid" }             // index outside 0..turningPoints.length-1 → 400
  | { kind: "conflict" }            // not choosing, different index

planDecision(session, turns, turnIndex, decision /* trimmed */):
  | { kind: "generate"; finishes: boolean }  // active, turnIndex = last, last has no decision
  | { kind: "current" }                       // turns[turnIndex].decision === decision
  | { kind: "conflict" }                      // everything else
```

`finishes` is `turnIndex === DECISIONS_PER_STORY - 1`; the next turn is `turnIndex + 1`. The out-of-range check for `choose` runs before the state check, so an invalid index on a finished story is still 400. Request bodies are parsed with Zod schemas in the same module built from `rules.ts` of `story-generation` (`typedNameSchema`, `decisionSchema`), plus `pointIndex` and `turnIndex` as non-negative integers.

### 5. Writes, atomicity and races

The service reads the story, plans, calls the generator (outside any transaction), then writes one batch:

| Action | Batch |
| --- | --- |
| Create | `insert sessions` (single statement) |
| Choose | `update sessions set status='active', chosen_point_index, updated_at where id and status='choosing'`; `insert turns (idx 0)` |
| Decision | `update turns set decision where session_id, idx and decision is null`; `insert turns (idx + 1)`; `update sessions set updated_at[, status='finished']` |

The race guard is the turns primary key: two writers of the same action both try to insert the same `(session_id, idx)`, the second batch fails with Postgres `23505` and rolls back entirely, including its update. The store's write methods return `"stored" | "lost_race"`, detecting `23505` by walking the error's `cause` chain (batch errors come from the Neon driver directly; single queries are wrapped in Drizzle's `DrizzleQueryError`). On `"lost_race"` the service re-reads the story and re-plans once: the same choice or decision now plans `current` (200), a different one `conflict` (409). A re-plan that still returns `generate` is an internal error (`500 internal`): no second model call, no second write, no retry loop.

*Alternative considered:* `select … for update` or an advisory lock to avoid the duplicate model call. Not available without interactive transactions, and a duplicate call costs at most one request of quota.

### 6. Rate limit

`createSession` validates the body first (400), then counts the owner's sessions with `created_at > now - 24h` before calling the model; at 10 or more it throws `ApiError("rate_limited")`. The count and the insert are separate statements, so two simultaneous creations at 9 can both pass; that bounds the overshoot at the number of parallel requests, accepted.

### 7. LLM calls

The three calls are exactly those of `story-generation` (design decision 5 there); this change adds no prompt and changes no budget.

| Endpoint | Generator | Inputs from storage | Output stored | Tokens (≤) |
| --- | --- | --- | --- | --- |
| `POST /api/sessions` | `suggestTurningPoints` | typed name (request) | leader, role, 1-3 points | ≈ 1,000 |
| `POST …/choose` | `writeOpening` | leader, chosen point | turn 0 | ≈ 1,500 |
| `POST …/decisions` | `writeContinuation` | leader, chosen point, all turns with the new decision on the last | turn `idx + 1` | ≤ 6,000 |

For `writeContinuation` the service passes every stored turn with the new decision attached to the last one, so the generator receives 1-3 complete turns and derives continuation versus epilogue itself.

**When the whole chain fails** the generator throws `LlmUnavailableError`; the service has written nothing yet and lets it propagate; `toErrorResponse` maps it to `503 llm_unavailable` with the message "The narrator is unavailable right now. Please try again." The `play-ui` change shows that message with a retry that repeats the same request.

A `StoryInputError` from a generator here means stored data broke a limit (the request was already validated), so it maps to `500 internal`.

### 8. HTTP layer

`errors.ts` defines `ApiError(code, message?)` with the code → status table from the spec and a default English message per code, and `toErrorResponse(error: unknown): Response`: `ApiError` → its status; `LlmUnavailableError` → 503; anything else → `console.error` and `500 internal` with a generic message. Each route handler is:

```ts
// Explicit params type: the global RouteContext helper depends on generated route types,
// which `tsc --noEmit` in `npm run verify` runs before `next build` creates them.
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readJson(request);           // undefined on bad JSON; the service rejects it
    const owner = await readOwnerId();
    return Response.json(await chooseTurningPoint(owner, id, body));
  } catch (error) {
    return toErrorResponse(error);
  }
}
```

Body schemas are applied in the service (it already owns the rules), so a handler does not know them. `readJson` returns `undefined` for a body that is not JSON, which fails the body schema, so the service alone fixes the check order from the spec: for story actions the id and owner lookup (404) runs before body validation (400), then the plan (409/200); for creation, body validation (400) runs before the rate-limit count (429). A non-UUID `id` is rejected in the service as `not_found` before any query, because Postgres would otherwise raise a cast error (500).

DTO mappers (`toStoryDto`, `toSummaryDto`) live in `rules.ts` as pure functions; they emit ISO timestamps and drop `model`.

## Risks / Trade-offs

- [A concurrent duplicate action makes two model calls] → The PK guarantees one stored result; the loser gets the current story or 409. Cost is one request of free quota.
- [Concurrent first creates in a browser without a cookie] → Each request issues its own owner id and stores its own story; the browser keeps the last `era_owner` it receives, so the other stories are unreachable (404). Accepted; the client must not send a second create while one is pending.
- [Rate limit overshoot under parallel creates] → Bounded by parallelism; IP limits are a non-goal.
- [Clearing cookies hides past stories forever] → Accepted in the product spec; stories stay in the database.
- [No integration tests against Postgres] → The SQL is small; the batch statements, the PK race and the migration are checked once manually against Neon (task 6.2), and the race logic is unit-tested through the store interface.
- [A Vercel request killed mid-generation] → Nothing is written before the model answers, so the story is unchanged and the client can retry.

## Migration Plan

1. Generate and commit `drizzle/0000_*.sql`.
2. Apply it with `npm run db:migrate` to the Neon database before deploying the routes; the production deploy uses the same database.
3. Rollback: revert the deploy; the tables can stay (nothing else reads them) or be dropped.
