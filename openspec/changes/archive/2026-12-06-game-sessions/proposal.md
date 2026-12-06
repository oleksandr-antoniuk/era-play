# Proposal

## Why

The story generators from `story-generation` exist but nothing can call them: there is no place to keep a story, no way to tell one browser's stories from another's, and no API for the UI to drive. This change turns the generators into a playable, resumable game on the server, so the `play-ui` change only has to draw it.

## What Changes

- Store stories in Postgres: a `sessions` table (leader, turning points, chosen point, status) and a `turns` table (narrator text, the visitor's decision, the model that wrote it).
- Give each browser an anonymous identity: an httpOnly cookie with a random owner id, set when the browser creates its first story. A story is visible only to the browser that owns it; to anyone else it does not exist.
- Enforce the game rules on the server: a story moves `choosing → active → finished`, has exactly three decisions, and an action that does not fit the current state is refused.
- Make choosing and deciding safe to repeat: choosing the same turning point again, or resending the decision already recorded for a turn, returns the current story without calling a model.
- Add five JSON endpoints: create a story from a leader name, list the browser's stories, read one story, choose a turning point, submit a decision.
- Report every failure with a stable error code: invalid input, not found, conflict, unknown leader, rate limited (more than 10 new stories in 24 hours), narrator unavailable. A failed model call saves nothing, so the visitor can retry the same action.

## Non-goals

- Any page or client code — the `play-ui` change.
- Accounts, login, sharing a story by link, transferring stories between browsers.
- Deleting or editing stories, or undoing a decision.
- Rate limiting by IP address or for actions other than creating a story.
- Streaming, background generation or a job queue: each request waits for its model call.
- Storing the model and token counts of the turning points call (only turns record their model).
- Integration tests against a real database; the data layer is checked manually against Neon.

## Capabilities

### New Capabilities

- `anonymous-owner`: the anonymous browser identity — how the owner cookie is issued and read, and how ownership hides one browser's stories from every other browser.
- `game-sessions`: the story lifecycle and its HTTP API — creating, listing, reading and advancing a story, the state rules, idempotent retries, the rate limit and the error responses.

### Modified Capabilities

None. (`story-generation` and `llm-fallback` are used as specified.)

## Impact

- **Routes (new):** `POST /api/sessions`, `GET /api/sessions`, `GET /api/sessions/[id]`, `POST /api/sessions/[id]/choose`, `POST /api/sessions/[id]/decisions`.
- **Database tables (new):** `sessions`, `turns`, with the first Drizzle migration under `drizzle/`.
- **Cookie (new):** `era_owner`, httpOnly, `SameSite=Lax`, one year.
- **Environment variables:** none added; `DATABASE_URL` becomes required for these routes.
- **Code:** `src/server/db/schema.ts` filled in; new `src/server/sessions/` (rules, owner cookie, data access, service) and `src/server/http/` (error responses) with unit tests; thin Route Handlers under `src/app/api/sessions/`.
- **Docs:** `docs/spec.md` section 7 aligned with this change (the `rate_limited` rule, the `internal` error code, non-UUID ids); layout in `CLAUDE.md` and `README.md`.
