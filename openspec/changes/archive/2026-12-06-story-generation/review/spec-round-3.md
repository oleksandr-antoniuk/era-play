# Spec review — story-generation, round 3 (mode: spec)

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|---|---|---|---|---|
| minor | specs/story-generation/spec.md:149 (R3-01) | No length limit says what a "character" is. The 3-bytes-per-character worst case holds only for UTF-16 code units. | If an implementer counts code points, a 600-character decision can be 2,400 bytes. Over three decisions that adds about 600 tokens the size test never builds. | State that lengths are counted in UTF-16 code units (JS string length, as Zod checks). |
| minor | specs/story-generation/spec.md:23 (R3-02) | Unclear whether a "not recognized" result carries the model and token counts. The design signature returns `{ recognized: false }` only. | Two return shapes are possible, and `game-sessions` may or may not be able to record the cost of the call. | State it in the requirement: either match the design, or add `generation` to the variant and test it. |
| minor | specs/llm-fallback/spec.md:93 (R3-03) | The rule "no model answer in logs" has no scenario or test. Only "no part of the prompt" is checked. | Logging `error.message` on an invalid answer passes every listed test but breaks the rule. | Add an `invalid_output` logging scenario, and check for a marker string from the mocked answer in task 1.4. |
| minor | specs/story-generation/spec.md:62 (R3-04) | The spec requires the second person only for the opening. The design and task 2.3 require it for every narrator prompt. | Continuation and epilogue prompts could drop it, which is the "your predecessor" failure the design measured. | Add the second-person instruction to the continuation and epilogue requirements, or to a shared narrator requirement. |
| minor | specs/story-generation/spec.md:10 (R3-05) | The design's "two points rather than a third the model is unsure of" is missing from the spec and from task 2.3. | A documented mitigation for wrong facts can disappear without any test failing. | Add the instruction to the requirement and to the prompt checks in task 2.3. |
| nit | specs/story-generation/spec.md:105 (R3-06) | The spec does not say whether length validation runs before or after angle brackets are removed. | Input made only of angle brackets passes validation and reaches the model as an empty field. | State which text the limits apply to. |

## Verdict

**Ready to implement.** There are no blocker or major findings. Each of the five minor findings can be recovered from context or covered by the design, and each fix is one sentence of spec text plus, for some, one extra test assertion. The fixer can apply them during implementation without another review pass.
