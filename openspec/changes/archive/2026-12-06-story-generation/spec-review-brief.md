# Spec review brief — story-generation

Carried-over knowledge for `/spec-review-loop`. Every reviewer reads this file and obeys it.

## KNOWN CONTEXT

Facts already established. Reviewers must not re-derive or re-report these.

- The smoke script (tasks 4.1-4.3) is developer tooling traced to design decision 8, not to a spec Requirement; its non-zero exit on failure is stated there.
- Input validation runs before the chain is built (`chain ?? modelChain()` after validation), so invalid input yields `StoryInputError` even on a misconfigured chain.
- Typed leader name (2-80) and canonical leader name (1-80) are deliberately separate limits; docs/spec.md §3 sets the typed one.
- Token counts the provider leaves `undefined` are returned as 0.
- Factual accuracy of turning points and the epilogue is checked only by the manual smoke run (task 4.3); the spec guarantees the instructions, not the facts.
- Model identifiers in results, errors and logs are `provider:modelId` strings (design decision 1).
- "Plain prose without markup" is an instruction to the narrator only; narratives are never checked or stripped for markup.
- The worst-case size fixture uses 3-byte characters for every model-written leader and turning-point field and for decisions; only narratives are ASCII.
- Every character limit counts UTF-16 code units (JavaScript string length, Zod's default), so 3 UTF-8 bytes per character is the true worst case.
- A "not recognized" turning points result is `{ recognized: false }` with no `generation` (design decision 7 signature).
- The second-person rule applies to all three narrator calls (opening, continuation, epilogue), stated in each requirement.
- Input limits apply to the trimmed text before `sanitizeForPrompt` removes angle brackets; a decision of `<>` is valid and sent as an empty delimiter.
- The request size estimate is `ceil(UTF-8 bytes / 3)` of system and user text plus the output limit (700 narrator, 600 turning points), stated in the spec Requirement.
- Both turning points and narratives are accepted only on finish reason `stop`; any other finish counts as a model failure.
- An empty chain passed to `generateWithFallback` is a configuration error (plain `Error`), never an `LlmUnavailableError`; `parseModelChain` already throws for an empty `LLM_MODELS`.
- SDK parse failures (`NoObjectGeneratedError`, `NoOutputGeneratedError`) are `invalid_output`; they carry the raw answer (`text`, `JSONParseError` cause message), so the log test covers that path with a marker (tasks 1.2, 1.4).
- The turning points `recognized` flag must be a JSON boolean and is never coerced (unlike a digit-string year); a missing, `null` or string flag is a model failure.
- The request size bound is test-enforced for all four request shapes: the three-turn epilogue, turning points (`+ 600`), opening and two-turn continuation (task 2.4).

## REJECTED BY FIXER

Findings the fixer declined. A reviewer re-raises one only with a new argument, by setting
`disputes` to its id — which stops the loop for an owner decision.

| round | id | anchor | reason |
|-------|----|--------|--------|
|       |    |        |        |

## DO NOT REPORT

Rejected by the owner. Only the owner adds rows here.

| round | finding | file | why rejected |
|-------|---------|------|--------------|
| 1 | R1-01: the 6,000-token bound does not cover non-English narratives the validation accepts | specs/story-generation/spec.md | Owner decision: the bound covers English narratives only; a byte limit or smaller limits are not wanted, and the risk of a non-English narrative exceeding it is accepted within the 2,000-token headroom. |
| 2 | R2-01: the language of the turning points answer is not specified | specs/story-generation/spec.md | Owner decision: the turning points answer (canonical name, role, titles, summaries) is in English whatever the language of the typed name. This is an instruction to the model, not validated; the size bound keeps those fields at 3 bytes per character. |
