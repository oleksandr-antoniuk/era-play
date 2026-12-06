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
| `npm run db:generate` / `db:migrate` | Generate SQL migrations from the Drizzle schema and apply them |
| `npm run db:push` / `db:studio` | Push the schema without migrations; open Drizzle Studio |

## Layout

```
src/app/            routes: pages and API route handlers
src/server/env.ts   validated server environment
src/server/db/      Drizzle schema and client
src/server/llm/     model chain configuration
drizzle/            generated SQL migrations
openspec/           specs and change proposals (OpenSpec)
```

## Technical decisions

_To be written._

## How AI was used during development

_To be written._

## How the results were verified

_To be written._
