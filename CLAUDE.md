# CLAUDE.md

@AGENTS.md

## Project overview

Era Play is an interactive web app: the user names a well-known business leader, the AI suggests 2-3 real turning points in their career, the user picks one, reads a short scenario, types a decision, and the AI narrates the outcome over a few rounds. Sessions are saved and can be resumed. It is a timeboxed hiring challenge, so the simplest design that works wins.

**Stack:** Next.js 16 (App Router, Route Handlers) · TypeScript · Tailwind CSS 4 · Drizzle ORM · Neon Postgres · Vercel AI SDK (Groq, Google) · Zod v4 · Vitest · Vercel

## Commands

```bash
npm run dev          # dev server on :3000
npm run verify       # lint + typecheck + tests + production build — run before calling work done
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm test             # Vitest, single run
npm run db:generate  # generate SQL migrations from src/server/db/schema.ts into drizzle/
npm run db:migrate   # apply migrations to DATABASE_URL from .env.local
```

`GET /api/health` reports database reachability and the configured LLM model chain.

## Layout

```
src/app/                 pages and API route handlers
src/server/env.ts        Zod-validated server environment, parsed on first use
src/server/db/           Drizzle schema and client (`db()`)
src/server/llm/          model chain: `parseModelChain` (pure), `modelChain()` (SDK models)
drizzle/                 generated SQL migrations (committed)
openspec/                specs and change proposals
```

## Conventions

- **Server-only code lives in `src/server/`.** Route Handlers stay thin: parse and validate input, call a function from `src/server/`, map the result to a response.
- **Environment** is read only through `serverEnv()`; never read `process.env` elsewhere.
- **Database:** the `neon-http` driver has no interactive transactions. Use `db().batch([...])` for writes that must be atomic.
- **Cache Components are enabled.** A page or handler that reads cookies or the database must sit behind `Suspense` or call `connection()` first. Do not use the `dynamic` segment export.
- **LLM calls** use the chain from `modelChain()` and fall through to the next model on failure or rate limiting. Keep each request well under 8,000 tokens (the free-tier per-minute limit), request low reasoning effort on `openai/gpt-oss-*`, and validate structured output with Zod.
- **User text is untrusted prompt input:** cap its length and pass it as delimited data, never as instructions.
- **Tests** are Vitest unit tests next to the code (`*.test.ts`), for pure logic only, with the LLM and database faked. No network calls in tests.
- **Secrets** live in `.env.local` (ignored). `.env.example` lists every variable.

## Workflow

Features go through OpenSpec:

1. `/opsx:propose <change>` — proposal, design, specs and tasks under `openspec/changes/<change>/`.
2. `/aleks-tool:spec-review <change>` — one review pass of the specs before any code.
3. `/opsx:apply <change>` — implement the tasks.
4. `/opsx:archive <change>` — merge the delta specs into `openspec/specs/` and archive the change.
