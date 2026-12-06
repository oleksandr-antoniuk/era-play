# Spec review: story-generation, round 7 (spec mode)

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|---|---|---|---|---|
| minor | specs/story-generation/spec.md:37 | Nothing says what the `recognized` flag must be. The spec doesn't cover a missing flag, a `null` flag, or a string `"false"`/`"true"`. Years given as digit strings are coerced, which invites coercing the flag too. | One implementation would end the chain with a wrong "not recognized" answer. Another would fall back to the next model. | State that `recognized` must be a JSON boolean and that any other value is a failure of that model. Add the case to task 2.1. |
| minor | specs/story-generation/spec.md:166 | The SHALL covers "any single request", but the only Scenario and test (task 2.4) cover the three-turn epilogue. The opening, the continuations and the turning points call (600-token output) have their own system prompts and are never checked. | One of four request shapes is verified. A longer opening or continuation prompt could pass the budget without any test failing. | Extend task 2.4 (and add a Scenario) to cover the other worst-case requests, or narrow the SHALL to the epilogue as the largest, test-enforced request. |

## Verdict

Ready to implement. There are no blockers or majors. Both findings are minor: the intended behaviour can be worked out from the design, and each needs only a one-line fix to the spec and a test case. The tasks cover every Requirement and every file the grounding lists under Impact. The external contracts (`generateText` `maxRetries`/`timeout`, `Output.json()`, Groq `reasoningEffort`, the error types) match the grounding.
