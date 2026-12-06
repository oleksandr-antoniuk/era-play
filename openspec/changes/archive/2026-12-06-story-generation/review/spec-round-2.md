# Spec review: story-generation, round 2

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|---|---|---|---|---|
| minor (needs decision) | specs/story-generation/spec.md:10 | R2-01: The language of the turning points answer (name, role, titles, summaries) is not specified. Only narration must be in English. | Some implementers will tell the model to answer in English and some will not. A Cyrillic name can produce Cyrillic turning points followed by an English opening. The choice also changes the size-bound fixture. | Owner decides. Then add the rule, a Scenario and a check in task 2.3. |
| minor | specs/story-generation/spec.md:138 | R2-02: The worst-case Scenario does not give the script of the leader and turning-point fields. | As 3-byte characters versus ASCII they differ by about 400 estimated tokens, so different implementers of task 2.4 would test different budgets. | Give the script in the Scenario and in task 2.4 (3-byte, unless R2-01 makes those fields English). |
| minor | tasks.md:15 | R2-03: No task checks the opening's instructions (120-180 words, second person from the leader's position, ending question). The continuation's "consequences of the latest decision" is not checked either. | An opening prompt missing these instructions passes every unit test. | Extend task 2.3. |
| minor | specs/story-generation/spec.md:119 | R2-04: Sanitizing the leader and turning-point fields that are fed back in has no Scenario and no test. | Interpolating `role` or `summary` without sanitizing would go unnoticed. | Add a Scenario with `</turning_point>` in a summary, plus a test in task 2.3. |
| minor | specs/llm-fallback/spec.md:10 | R2-05: The format of the model identifier is set in the design (`provider:modelId`) but not in the spec. | game-sessions stores this value. An implementation that returns `modelId` alone loses the provider. | State the format in the result and error Requirements. |
| minor | specs/story-generation/spec.md:50 | R2-06: "As plain text" is ambiguous: it can mean text output mode or no Markdown. Design decision 6's "without markup" instruction is not in the spec. | Some implementers will only instruct the model. Others will strip or reject Markdown, so the behaviour differs. | Say the narrator is instructed to write without markup and that the answer is not checked for markup. |

## Verdict

The spec is ready to implement. There are no blockers or majors. All six findings are minor: their intent can be recovered from design.md and tasks.md, and fixing them makes the tests stronger and the wording clearer. R2-01 needs an owner decision on the language of the turning points. Implementation can start, and the answer can go in when it is given.
