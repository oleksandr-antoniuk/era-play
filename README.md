# Era Play

Step into the shoes of a famous business leader, pick a real turning point in their career, and decide what happens next. An AI narrator plays out the consequences over three decisions; sessions are saved and can be resumed.

**Live demo:** https://era-play.vercel.app/

**Stack:** Next.js 16 (App Router, Route Handlers) · TypeScript · Tailwind CSS · Neon Postgres via Drizzle · Vercel AI SDK with free Groq models · Zod · Vitest · Vercel.

## Run locally

```bash
npm install
cp .env.example .env.local   # DATABASE_URL, GROQ_API_KEY, LLM_MODELS
npm run dev
npm run verify               # lint, typecheck, tests, build
```

Code lives in `src/app` (pages, API routes), `src/client` (browser code) and `src/server` (database, models, game rules). The full spec is in `docs/spec.md`.

## Technical decisions

- **One Next.js app on free tiers.** Pages and a JSON API in one deploy: Vercel, Neon and Groq, no paid service, no separate backend.
- **Server-owned state machine.** A story moves `choosing → active → finished` (one choice, three decisions, the third gives the epilogue). The client renders what the server returns, so a reload resumes exactly where the story stopped. A failed model call writes nothing, and repeating an applied action returns the current story, so every action can be retried.
- **Atomic writes, a primary key as the race guard.** The HTTP database driver has no interactive transactions, so each action is one `db().batch` after the model call. Two parallel decisions for the same turn collide on `(session_id, idx)`: one gets 200, the other 409.
- **Anonymous ownership.** An HttpOnly `era_owner` cookie with a random UUID filters every query, so another browser sees "not found". No accounts. Creation is capped at 10 stories per owner per day to protect the free quota.
- **Fallback chain of free models.** `LLM_MODELS` lists models in priority order; `generateWithFallback` makes one attempt per model and moves on after a rate limit, timeout or invalid answer. If all fail, the API answers 503 and the UI offers a retry.
- **Validated output, untrusted input.** Model output is checked with Zod (2-3 real turning points, lengths, unknown leaders refused). Visitor text is length-capped and passed to the model as delimited data, and everything is rendered as plain text.
- **Known limits.** The model can get dates wrong, mostly for lesser-known leaders, and nothing grounds the facts in an external source. A cleared cookie loses access to the stories.

## How AI was used

Built with Claude Code in a spec-first workflow ([OpenSpec](https://github.com/Fission-AI/OpenSpec)): an overall spec (`docs/spec.md`), then three changes (`story-generation`, `game-sessions`, `play-ui`), each with a proposal, design, scenarios and tasks. Reviewer and fixer agents reviewed every spec for several rounds before any code, and `game-sessions` also got a multi-lens code review. The agent wrote nearly all of the code, tests and docs. I chose the stack and scope, wrote the project rules in `CLAUDE.md`, decided which review findings to fix, and read the generated stories to fact-check them. That reading found wrong dates and one-point answers, which led to fixes. Specs and review notes are in `openspec/`.

## How the results were verified

- **Automated:** `npm run verify` (ESLint, `tsc`, Vitest with the model and database faked, production build).
- **Real models:** a smoke script plays full stories against each model of the chain, including a nonsense name and a prompt-injection attempt, and prints token counts for a manual fact check.
- **By hand:** full stories in the browser and with `curl` against Neon: reload mid-story, resume from the list, a second browser cannot open a story, unknown names, failures and retries, a 360 px layout, and the same checks on the public URL.

The detailed records, including the wrong facts found, are in `docs/verification.md`.
