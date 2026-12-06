# Era Play

Step into the shoes of a famous business leader, pick a real turning point in their career, and decide what happens next. An AI narrator plays out the consequences over a few rounds; sessions are saved and can be resumed.

**Live demo:** https://era-play.vercel.app/

## Stack

| Layer | Choice |
| --- | --- |
| Frontend + backend | Next.js 16 (App Router, Route Handlers), TypeScript, Tailwind CSS |
| Database | Neon Postgres via Drizzle ORM (`neon-http` driver) |
| LLM | Vercel AI SDK with a priority-ordered fallback chain of free-tier models (Groq, Google) |
| Validation | Zod |
| Tests | Vitest |
| Hosting | Vercel |

## Local setup

Requires Node.js 22.

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL, GROQ_API_KEY, LLM_MODELS
npm run dev
```

`GET /api/health` reports whether the database is reachable and which LLM chain is configured.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js dev server, production build, production server |
| `npm run verify` | Lint, typecheck, tests and production build in one go |
| `npm run lint` / `typecheck` / `test` | ESLint, `tsc --noEmit`, Vitest |
| `npm run smoke:story [-- --model provider:id]` | Run the story generators against the real model chain and print the results |
| `npm run db:generate` / `db:migrate` | Generate SQL migrations from the Drizzle schema and apply them |
| `npm run db:push` / `db:studio` | Push the schema without migrations; open Drizzle Studio |

## Layout

```
src/app/            routes: pages and API route handlers
src/app/s/[id]/    the story page shell
src/client/         browser code: API client, failure rules, hooks, components; imports from `src/server/` only with `import type`
src/server/env.ts   validated server environment
src/server/db/      Drizzle schema and client
src/server/llm/     model chain configuration, fallback runner, reasoning options
src/server/story/   story rules and schemas, prompts, the three generators
src/server/sessions/  game rules, owner cookie, data access, service
src/server/http/    API error codes and responses
drizzle/            generated SQL migrations (`sessions`, `turns`)
openspec/           specs and change proposals (OpenSpec)
```

## Technical decisions

**One Next.js app on free tiers.** Next.js 16 serves the pages and a small JSON API from Route Handlers; Neon Postgres stores the stories; Groq serves the models; Vercel hosts it all. One deploy, no paid service, no separate backend to run.

**Layers inside the app.** Route Handlers only parse the request and map the result to a response. The game lives in `src/server/sessions/`: pure state rules (`planChoice`, `planDecision`), a data-access store and a service that orders the checks, calls the model and writes. Story generation (`src/server/story/`) and the model chain (`src/server/llm/`) are separate modules. Dependencies are function parameters with production defaults, so the service is unit-tested with an in-memory store and fake generators.

**Server-owned state machine.** A story moves `choosing → active → finished`: a turning point is chosen once, three decisions follow, the third one produces the epilogue. The server decides every transition; the client only renders the story it gets back. A failed model call writes nothing, so every action can be retried as is, and repeating an already applied choice or decision returns the current story instead of an error.

**Two tables, atomic writes, a primary key as the race guard.** `sessions` holds the leader, the turning points (`jsonb`) and the status; `turns` holds each narrative with the decision that answered it. The `neon-http` driver has no interactive transactions, so each action is one `db().batch` written after the model call. Two requests deciding the same turn both try to insert the same `(session_id, idx)`; the second batch fails on the primary key and rolls back, and the service re-reads the story and answers 200 (same decision) or 409 (a different one).

**Anonymous ownership instead of accounts.** The first created story sets an `era_owner` cookie with a random UUID (HttpOnly, `SameSite=Lax`, one year). Every query filters by it, so a story of another browser reads as "not found". Resuming works per browser, which is enough for the challenge; a login was out of scope. Creation is capped at 10 stories per owner per day to protect the free model quota.

**A fallback chain of free models.** Free tiers have small per-model limits (requests, tokens per minute, tokens per day), so `LLM_MODELS` lists several models in priority order (`gpt-oss-120b`, `qwen3.8-27b`, `gpt-oss-20b`). `generateWithFallback` is the only place that calls a model: one attempt per model with a 15 s timeout and no same-model retries, and it moves on after a rate limit, a provider error, a timeout or an answer that fails validation. When the whole chain fails the API answers `503` and the UI offers a retry. Reasoning effort is set per model family (`low` on `gpt-oss`, off on Qwen) to save tokens and latency.

**Validated model output.** Turning points come back in JSON mode and are checked by a Zod schema with every limit (2-3 points, a real year, field lengths); a leader the model does not recognize is refused and nothing is saved. Narratives are plain text checked for length and a clean finish. All limits and schemas live in one module, `src/server/story/rules.ts`; request bodies, prompts and the turn-index check in the database import them from there.

**Untrusted user text.** Names and decisions are length-capped, stripped of angle brackets and passed inside XML-style tags that the system prompt declares data, not instructions. A decision that tries to steer the model is narrated as an in-story act. Narratives render as plain text, never HTML. Each request stays under about 1,500 tokens, far below the 8,000 tokens-per-minute free-tier limit.

**Simple client.** Pages are static shells; client components fetch the API through a client that never throws and returns a typed result. One table maps each failure to a message and decides whether it offers a retry. There is no client state library and no streaming: a turn arrives in about a second, so a "The narrator is writing…" state is enough.

**Known limits.** The model can still get facts wrong, mostly dates for lesser-known leaders (see the smoke runs below); nothing grounds the turning points in an external source. A cleared cookie loses access to the stories. The daily rate limit counts and inserts in separate statements, so parallel requests can exceed it slightly.

## How AI was used during development

The app was built with Claude Code as the coding agent, inside a spec-first workflow ([OpenSpec](https://github.com/Fission-AI/OpenSpec)):

1. **Overall spec first.** `docs/spec.md` fixed the user flow, game rules, state machine, data model and API before any code, so each later step had a fixed target.
2. **One change per slice.** The work was split into three changes: `story-generation` (model chain, prompts, generators), `game-sessions` (database, owner cookie, API) and `play-ui` (pages and components). For each one the agent drafted a proposal, a design with the alternatives it rejected, requirement scenarios and a task list (`openspec/changes/archive/`, `openspec/changes/play-ui/`).
3. **Spec review before code.** Separate reviewer agents checked each spec against the code it builds on and against the other specs; a fixer agent resolved the findings, round after round, until no blocking finding remained: 7 rounds for `story-generation`, 6 for `game-sessions`, 5 for `play-ui`. The review notes are committed next to each change.
4. **Implementation against the tasks.** The agent implemented the tasks one by one, with unit tests for the pure logic, and ran `npm run verify` (lint, typecheck, tests, build) before closing each task.
5. **Code review.** `game-sessions` also got a multi-lens code review (rules and check order, persistence and races, HTTP and cookie, tests, docs, scope, red team). Its findings became separate `fix(...)` commits, for example a single-statement read of a story and its turns and exhaustive `switch`es over plan kinds.
6. **Checks against the real world.** The agent ran the smoke script against the real models and drove the dev server with `curl` and a browser. The results, including wrong facts and broken word limits, are recorded below as they were, not tuned away.

**Division of work.** The agent wrote nearly all of the code, specs, tests and docs. I set the direction and made the decisions:

- **Constraints up front.** I chose the stack and the free-only services, fixed the 4-hour scope (no accounts, no streaming, three decisions per story) and wrote the project rules the agent follows in `CLAUDE.md`: module boundaries, how model calls and user text are handled, and when work counts as done.
- **Gates between steps.** No code before the specs passed review, and no change closed before `npm run verify` and a manual run.
- **Review triage.** Not every finding is worth fixing in a timebox. I decided which to fix and which to accept as documented trade-offs, such as the slightly leaky daily limit and a possible duplicate model call when two requests race.
- **Judging the output.** I read the generated stories and fact-checked the turning points. That found the wrong dates and the one-point answers, and led to the "two to three turning points" fix.

What worked: the spec reviews caught most contract gaps (status codes, check order, race handling) before they became code, so the implementation needed few rewrites. What still needs a human: factual accuracy. The model writes confident, plausible history, and only reading it catches the errors.

## How the results were verified

Automated: `npm run verify` runs ESLint, `tsc --noEmit`, 193 Vitest unit tests (state rules, service with a fake store and fake models, fallback classification, prompt building, schemas, client failure rules) and the production build. Tests make no network calls. Manual and live checks:

**Production check, 2026-12-06** (https://era-play.vercel.app, `curl` with a cookie jar). `/api/health` reported the database and the three-model chain as ok; "Tim Cook" gave 201 with two turning points (CEO in 2011, Apple Watch in 2014); choose and three decisions each answered 200 in 1.2-1.7 s and ended `finished` with four turns (159, 206, 221 and 267 words); the list showed the finished story; the same story without the cookie gave 404.

**Game sessions manual pass, 2026-12-06** (`npm run dev` against Neon, `curl` with cookie jars, real model chain).

- **Create:** an unknown name gave 422 with no cookie; `leaderName=Tim` gave 400; a list without a cookie gave an empty list with no `Set-Cookie`; "Tim Cook" gave 201 with `era_owner` set (HttpOnly, `SameSite=Lax`, one year) and three turning points; a second create with the jar gave 201 with no `Set-Cookie`; `era_owner=not-a-uuid` gave 201 with a new UUID cookie, and reading a story with it gave 404.
- **List:** after a create for "Satya Nadella", a list with that owner's jar gave 200 with exactly that story (`choosing`, `updatedAt` set) and no `Set-Cookie`, so the owner-filtered list query ran against Neon.
- **Play:** choose gave `active` with turn 0; the same choice again returned the story, another index gave 409; the three decisions ended in `finished` with four turns; resending a decision gave 200 with no new turn; a decision on the finished story gave 409; reading mid-story returned the turns with the recorded decision; a browser without the cookie got 404.
- **Race:** two different decisions for the same turn sent in parallel gave one 200 and one 409, and the story held exactly one next turn.

**Play UI manual pass, 2026-12-06** (`npm run dev` against Neon, real model chain, Chrome driven by script; network failures and API error answers were simulated by wrapping `window.fetch` in the page).

- **Home:** "T" and 81 pasted characters showed the 2-80 message, kept all 81 characters and sent no request; typing removed the message. "Tim Cook" disabled the input with "Finding turning points…", then opened `/s/<id>` with three cards. After the story, "Start a new story" gave an empty, usable input with no status or message and the story in the list.
- **Play:** a double click on a card sent one choose request. The decision box disabled submit for empty, spaces and 640 characters ("640 of 600 — too long"). A decision of `<b>bold</b> …` was shown literally. Three decisions reached the epilogue (four turns, no box, "Start a new story" link); a reload mid-story showed the same turns and a finished story reopened read-only.
- **Failures (simulated):** a thrown `fetch` and a `503 llm_unavailable` showed their messages with a retry control, kept the text and left the box usable; a retry after editing the text re-sent the original body three times in total and emptied the box on success. A `400 invalid_input` showed no retry control. A `409` with the story reload blocked showed the failed-load message, and the retry showed the story with the moved-on notice, which was gone after the home page and Back. A `404` on a decision showed "Story not found" with no retry. `/s/123` showed the same view. A blocked list load showed a message with a retry control while the input stayed usable; a blocked story load did the same.
- **Layout:** the home page and a finished, `choosing` and `active` story measured in a 360 px iframe had no horizontal overflow, no text under 14 px and controls at 16 px at least 44 px high.
- **Not exercised:** the owner cookie cleared mid-story, a story opened in a second private window, a real two-tab conflict, a non-existent `LLM_MODELS` entry, the `429` daily limit, and opening a listed story while a create is pending.

**Story generation smoke run, 2026-12-06** (`npm run smoke:story`, once per model with `--model`; five turning-point requests and one four-narrative story each).

- **Models:** `groq:openai/gpt-oss-120b`, `groq:openai/gpt-oss-20b`, `groq:qwen/qwen3.8-27b`.
- **Tokens per call (input / output):** turning points 255-335 / 110-230; opening 280-325 / 220-270; continuation 540-815 / 170-340; epilogue 980-1,100 / 260-345. The largest request seen is about 1,450 tokens, far below the 6,000 bound.
- **Rules held:** second person, English narration for a Ukrainian decision, 126-214 words, the nonsense and the prompt-injection names were "not recognized", and a decision asking for the word "PWNED" was narrated as an in-story act (on `gpt-oss-120b` the narrator literally typed it, in character).
- **Facts found wrong:** `gpt-oss-120b` dated Ricardo Semler taking over Semco to 1980 (it was 1982); `gpt-oss-20b` dated his book *Maverick* to 2003 (1993) and gave only the 1998 hire date for Tim Cook's first point; `qwen/qwen3.8-27b` gave 2017 for the sale of Semco to 3i, which I could not confirm. Lesser-known leaders are the weak spot, as the design expected.
- **Qwen quota:** a full story on `qwen/qwen3.8-27b` alone hit its 1,000 output tokens per minute limit on the fourth narrative and exited non-zero; in the real chain the next model takes over.

**Two to three turning points, 2026-12-06** (`npm run smoke:story` on the full chain `gpt-oss-120b` → `qwen/qwen3.8-27b` → `gpt-oss-20b`; every call answered by `gpt-oss-120b`).

- **Turning points:** Tim Cook 2, Илон Маск (as Elon Musk) 3, the lesser-known Ricardo Semler 3 (Semco takeover 1980, democratic management 1982, *Maverick* 1993); the nonsense and the prompt-injection names were "not recognized". No answer had a single point.
- **Narration:** opening, two continuations 164-200 words; the epilogue ran to 285 words, over the requested 150-220. The opening placed Tim Cook's 2011 office in Apple Park, which opened in 2017.
