# Spec review: story-generation, round 4 (mode: spec)

| severity | spec file:line | issue | why it will bite during implementation | suggested resolution |
|----------|----------------|-------|----------------------------------------|----------------------|
| minor | specs/story-generation/spec.md:155 | R4-01: The requirement bounds the "estimated size" but names neither the estimator (`ceil(utf8Bytes / 3)`) nor the 700-token output limit. Only design decision 5 has them. | With a lenient estimator the bound cannot fail. Tasks 2.2 and 2.4 pin both values, so the risk is a stale spec after archive rather than a divergent first build. | Put the formula and the output limit in the Requirement or the worst-case Scenario. |
| minor | specs/story-generation/spec.md:106 | R4-02: The spec does not say whether the input limits apply before or after angle brackets are removed (line 134). | A decision of `<>` gives an input error under one implementation and an empty decision delimiter under the other. | State that limits apply to the trimmed text before sanitizing, which matches design decisions 6 and 7. |
| minor | specs/story-generation/spec.md:14 | R4-03: The "Well-known leader" and "Opening is generated" scenarios do not check the model and token counts that their Requirements demand. | A generator that drops or zeroes the counts would pass every story-generation scenario. Task 3.1 tests them anyway. | Add an AND clause naming the model and its input and output token counts. |

## Verdict

**Ready to implement.** The three findings are minor. The intent of each can be recovered from `design.md` and `tasks.md`, which already pin the behaviour. No blocker or major finding remains, and none needs an owner decision.
