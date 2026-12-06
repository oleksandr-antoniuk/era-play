# Proposal

## Why

The app's whole value is the text an AI narrator writes, and that text comes from free-tier models that are rate-limited, occasionally return malformed output and differ in what request options they accept. Nothing else in the app can be built or judged until story generation works reliably on those models, so it goes first.

## What Changes

- Add a fallback runner over the configured model chain: one attempt per model, in priority order; a rate limit, provider error, timeout or invalid output moves on to the next model; when every model fails the caller gets a single typed "unavailable" error.
- Add three story generators as server functions:
  - **Turning points** — from a typed leader name, either "not a recognizable business leader" or the leader's canonical name, role and 1-3 real turning points (title, year, one-sentence summary).
  - **Opening scenario** — a short second-person scenario for the chosen turning point that ends with a question.
  - **Continuation / epilogue** — the consequences of the visitor's latest decision and the next dilemma; after the last decision, an epilogue that also says what the leader really did.
- Validate everything a model returns before it is used, and treat visitor-typed text (leader name, decisions) as delimited data inside the prompt.
- Bound the size of every request so one call stays under the free-tier per-minute token limit, with a unit test on the worst case.
- Add a smoke script that runs the generators against the real model chain and prints the output for a manual fact and quality check.

There is no user-visible change yet: no page or route calls the generators until the `game-sessions` and `play-ui` changes. The observable results of this change are the unit tests and the smoke script output.

## Non-goals

- API routes, database tables, the owner cookie and session state — the `game-sessions` change.
- Any UI — the `play-ui` change.
- Streaming output.
- Grounding turning points in an external source such as Wikipedia; facts come from the model's own knowledge.
- Retrying the same model, backoff, or remembering across requests that a model is rate-limited.
- Summarizing or truncating story history.
- Content moderation beyond the instructions in the prompt.

## Capabilities

### New Capabilities

- `llm-fallback`: running one LLM call across the priority-ordered model chain — attempt order, what counts as a failure, per-model request settings, and the result when the whole chain fails.
- `story-generation`: the three story generators — their inputs, the shape and limits of what they return, how visitor text is handled in prompts, and the request size bound.

### Modified Capabilities

None.

## Impact

- **Routes:** none added or changed.
- **Environment variables:** none added; `LLM_MODELS`, `GROQ_API_KEY` and `GOOGLE_GENERATIVE_AI_API_KEY` are used as already defined.
- **Database tables:** none.
- **Code:** new `src/server/llm/fallback.ts` and `src/server/llm/reasoning.ts`; new `src/server/story/` (rules and schemas, prompts, generators) with unit tests; new `scripts/story-smoke.ts`.
- **Dependencies:** `tsx` added as a dev dependency to run the smoke script; new npm script `smoke:story`.
- **Docs:** `CLAUDE.md` and `README.md` layout updated; `docs/spec.md` section 8 already describes this design.
