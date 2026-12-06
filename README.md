# Era Play

Step into the shoes of a famous business leader, pick a real turning point in their career, and decide what happens next. An AI narrator plays out the consequences over a few rounds; sessions are saved and can be resumed.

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

_To be written._

## How AI was used during development

_To be written._

## How the results were verified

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
