# Spec review — game-sessions, round 4

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|----------|----------------|-------|----------------------------------------|----------------------|
| minor | specs/game-sessions/spec.md:174 | "Every error response SHALL have the body `{ "error": { "code", "message" } }`" has no scope; Next.js returns its own `405 Method Not Allowed` for a method a route does not export and its own 404 for unknown paths (era-play:node_modules/next/dist/docs/app/getting-started/route-handlers.md:43), neither with this body nor in the code table. | Literally false once the routes exist, or one implementer adds catch-all method handlers and another does not. Intent is recoverable from the code table, hence minor. | Scope it to the five endpoints ("Every error response from the five endpoints in this spec ..."), optionally noting that unsupported methods and unknown paths keep the framework defaults. |

## Verdict

Ready to implement. Every Requirement has concrete Scenarios and maps to a task, failure paths (chain failure, failed write, lost race, missing owner) are specified, the check order is fixed, and the contract with `story-generation` and `llm-fallback` matches the grounding. The one remaining finding is a wording scope fix that does not change any implementation of the five endpoints.
