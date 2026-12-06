# Design

## Context

The scaffold already provides `modelChain()` (`src/server/llm/models.ts`): the models from `LLM_MODELS` as AI SDK `LanguageModel` instances in priority order, currently `groq:openai/gpt-oss-120b`, `groq:qwen/qwen3.8-27b`, `groq:openai/gpt-oss-20b`. Nothing calls a model yet. Installed: `ai` 7.1, `@ai-sdk/groq` 4.0, Zod 4.6, Vitest 5.

This change adds no route, page or table. Its consumers are the later `game-sessions` change (which calls the generators and maps errors to HTTP) and a smoke script.

The approach rests on measurements taken against the real chain while writing this design (a handful of calls per model, 2026-12-06):

| Observation | Consequence |
| --- | --- |
| Strict `json_schema` response format works on both `gpt-oss` models, but `qwen/qwen3.8-27b` answered 400 `json_validate_failed` in 2 of 4 calls, including the one call whose schema had `minItems`/`maxItems` | Decision 3 |
| Schema-less JSON mode returned valid, correctly shaped JSON on all three models | Decision 3 |
| Reasoning tokens per call: `gpt-oss` at low effort 6-70; Qwen at `low` 85-320 on real prompts, at `none` zero. Qwen accepts both values | Decision 2 |
| Qwen has a separate limit of 1,000 **output** tokens per minute, and a request was refused when used + requested output exceeded it | Decisions 2 and 5 |
| Turning points call on `gpt-oss-120b`: about 320 input and 280 output tokens. A 166-word opening: 140 input, 233 output | Decision 5 |
| Latency 0.25-1.6 s per call | 15 s timeout is generous |
| `gpt-oss-120b` gave a wrong year in 2 of 7 turning-point answers; `gpt-oss-20b` produced one nonsensical point | Risks |
| A terse narrator prompt made the model write about the leader in the third person ("your predecessor") | Decision 6 |

## Goals / Non-Goals

**Goals:**

- One place that knows how to call a model safely (settings, timeout, fallback, failure classification), so generators only describe a prompt and how to validate the answer.
- Generators that are callable with a fake chain, so every rule in the specs has a unit test without network access.
- A request size bound that is enforced by a test rather than by an estimate in a document.

**Non-Goals:**

- A general LLM abstraction: there is exactly one call shape (system + one user message, text or JSON out).
- Remembering rate limits between requests. A 429 from Groq returns in about 200 ms, so trying a limited model first costs little.
- Tuning prose quality beyond a prompt that passes the smoke run.

## Decisions

### 1. One fallback function owns every model call

`src/server/llm/fallback.ts` exports `generateWithFallback`, the only caller of the AI SDK's `generateText` in the app:

```ts
generateWithFallback<T>({
  chain,                 // ChainModel[]
  system, prompt,
  json,                  // true → provider JSON mode, `parse` receives the parsed value
  maxOutputTokens, temperature,
  timeoutMs = ATTEMPT_TIMEOUT_MS, // exported constant, 15_000
  parse,                 // ({ value, finishReason }) => T; throws InvalidOutputError to reject
}): Promise<{ value: T; model: string; inputTokens: number; outputTokens: number }>
```

For each model in order it calls `generateText` with `maxRetries: 0`, `timeout: timeoutMs` and the reasoning options from decision 2, then runs `parse`. A token count the provider leaves `undefined` is returned as 0. Any thrown error is classified, logged with `console.warn` (model, kind, HTTP status — never prompt or answer text) and the loop continues. After the last model it throws `LlmUnavailableError` carrying `failures: { model, kind }[]`. `model` is always the `provider:modelId` string.

Classification is a pure function of the error: `APICallError` with status 429 → `rate_limited`; any other `APICallError` → `provider_error`; `AbortError`/`TimeoutError` → `timeout`; `InvalidOutputError` and the SDK's no-output/JSON-parse errors → `invalid_output`; anything else → `unknown`.

`chain` is a required argument here; the generators build it with `modelChain()` when the caller passes none, after validating their input. A configuration error thrown by `modelChain()` therefore surfaces before the loop starts and is never wrapped. `generateWithFallback` itself throws a plain `Error("model chain is empty")` for an empty `chain` before the loop, so an explicit `[]` (for example from a smoke `--model` id that matches no configured model) is a configuration error, not an `LlmUnavailableError` with no failures.

*Alternatives considered.* The AI SDK's own `maxRetries` retries the same model, which is the wrong response to a per-model quota. A provider-level fallback (for example a router provider or SDK middleware) cannot treat "valid HTTP response, invalid content" as a failure, and that is the failure Qwen actually showed.

### 2. Reasoning options are chosen per model family

`src/server/llm/reasoning.ts` exports a pure `reasoningOptions(spec)` returning the `providerOptions` fragment:

| Model | Option | Why |
| --- | --- | --- |
| `groq` + `openai/gpt-oss*` | `groq.reasoningEffort: "low"` | These always reason; `low` is the minimum |
| `groq` + `qwen/*` | `groq.reasoningEffort: "none"` | Up to 320 reasoning tokens per call would spend a third of Qwen's 1,000 output tokens per minute |
| anything else | none | Unknown models get the provider default rather than a value they may reject |

*Alternative considered.* The SDK's portable `reasoning: "low"` setting. For a model id missing from the provider's catalog (ours: `qwen/qwen3.8-27b`) it forwards `low` unchanged, which Qwen accepts but pays for in reasoning tokens; and `reasoning: "none"` on such a model is dropped with a warning. Explicit provider options are predictable for exactly the models in the chain.

### 3. JSON mode without a schema, validated with Zod in our code

The turning points call sets `output: Output.json()`, which asks the provider for JSON mode without sending a schema. The system prompt spells out the JSON shape (Groq's JSON mode requires the word "JSON" in the messages), and the parsed value is validated by a Zod schema in `src/server/story/rules.ts` that carries all the limits from the spec. As for narratives, `parse` first rejects an answer whose `finishReason` is not `stop`, since the SDK hands over parsed JSON on any non-`tool-calls` finish.

*Alternative considered.* `Output.object({ schema })` with strict `json_schema`. It is the stronger guarantee on `gpt-oss`, but it failed on Qwen in half of the calls (and in the one call with array bounds), and switching mode per model adds a second code path to test. With validation and fallback in place, one mode for all models is enough.

A valid `recognized: false` answer is returned as-is and ends the chain. Only invalid output moves on.

### 4. Narratives are plain text

Opening, continuation and epilogue use the default text output. `parse` rejects an answer whose `finishReason` is not `stop` or whose trimmed length is outside 300-2,000 characters. Word counts and "ends with a question" are instructions to the model, checked by eye in the smoke run, not validated: failing a model over a 190-word turn would burn quota for no visible gain.

*Alternative considered.* A JSON envelope such as `{ narrative, question }` or a separate `whatReallyHappened` field. It would let the UI style parts differently, but adds a failure mode to every turn and a column the data model does not have.

### 5. LLM calls and token budget

All three calls share `timeoutMs` 15,000 and the fallback chain. "Typical" is measured on `gpt-oss-120b`; "worst case" is the estimate the unit test enforces.

| Call | Inputs | Output | Temp. | Max output tokens | Typical tokens (in + out) | Worst case |
| --- | --- | --- | --- | --- | --- | --- |
| Turning points | System prompt, typed leader name (≤ 80 chars) | JSON `{ recognized, name, role, turningPoints: [{ title, year, summary }] }` | 0.2 | 600 | 320 + 280 | ≈ 1,000 |
| Opening | System prompt, leader name and role, chosen turning point | Text, 300-2,000 chars | 0.8 | 700 | 140 + 233 (short test prompt; the real system prompt adds ≈ 300) | ≈ 1,500 |
| Continuation / epilogue | System prompt, leader, turning point, 1-3 turns (narrative + decision each) | Text, 300-2,000 chars | 0.8 | 700 | not measured; expected 1,200-2,000 | ≤ 6,000 |

`maxOutputTokens` includes reasoning tokens on Groq, hence 700 for a text that needs about 300. It is also kept low because Groq's refusal on Qwen counted the requested output, not only the output already used.

The bound: `estimateTokens(text) = ceil(utf8Bytes / 3)` in `prompts.ts` — conservative for English (measured about 4.6 characters per token) and close for Cyrillic and CJK. A unit test builds the largest epilogue request the limits allow (three 2,000-character ASCII narratives, three 600-character decisions made of 3-byte characters, the leader name, role, turning point title and summary at their maximum length and made of 3-byte characters) and asserts `estimateTokens(system + prompt) + 700 ≤ 6,000`, leaving 2,000 tokens of headroom under the 8,000 per-minute limit. The same test fails if someone later lengthens a prompt or a limit past the budget. Because each call has its own system prompt, the test makes the same assertion for the worst-case turning points (`+ 600`), opening and two-turn continuation requests. Narratives are not validated for script: the bound assumes English narration, and a non-English narrative may exceed 6,000 tokens.

**When the whole chain fails**, the generator throws `LlmUnavailableError` and returns nothing. Nothing in this change is user-facing; the contract for later changes is: `game-sessions` maps it to `503 llm_unavailable` and writes nothing to the database, and `play-ui` shows "The narrator is unavailable right now" with a retry button that repeats the same action.

### 6. Prompts are pure builders with delimited data

`src/server/story/prompts.ts` exports `buildTurningPointsPrompt`, `buildOpeningPrompt` and `buildContinuationPrompt`, each returning `{ system, prompt }`. Rules live in `system`; everything dynamic lives in `prompt` inside tags:

```
<leader>Tim Cook — CEO of Apple</leader>
<turning_point year="2011">Appointed CEO of Apple: …</turning_point>
<story>
<narrator>…</narrator>
<decision>…</decision>
</story>
```

Every dynamic field — visitor text, and also model-written fields that are fed back in (leader, turning point, earlier narratives) — passes through `sanitizeForPrompt`, which removes `<` and `>` and trims. The system prompt states that tag contents are story data, that the reader **is** the leader ("You are …", never "he" or "your predecessor"), that the output is plain English prose without markup, and that any decision, however off-topic, is something the leader did in the story.

The turning points prompt asks for two or three events that are widely documented and the year each happened, forbids a point the model is unsure of, and asks for `{"recognized": false}` when the model cannot name two. The answer schema requires two to three points, so a one-point answer is a failure of that model like any other limit break.

### 7. Limits and story rules live in one module

`src/server/story/rules.ts` holds the constants (`LEADER_NAME_MAX = 80`, `DECISION_MAX = 600`, `NARRATIVE_MAX = 2_000`, `DECISIONS_PER_STORY = 3`, …), the Zod schemas for generator inputs and for the turning points answer, and the exported types. Generators validate their own inputs with these schemas and throw a `StoryInputError` before building the chain or calling any model: the typed leader name (2-80); the leader, turning point and turn narratives passed to `writeOpening` and `writeContinuation`, checked against the same limits as model output (name 1-80, role 1-120, title 1-120, summary 1-300, year 1700 to the current UTC year, narrative 300-2,000); the decisions (1-600) and the number of turns (1-3). `game-sessions` will import the same constants for request validation, so the token bound and the API limits cannot drift apart.

Whether a call produces a continuation or an epilogue is derived from the number of turns (`turns.length === DECISIONS_PER_STORY`), not passed as a flag, so a caller cannot ask for a fourth dilemma.

Generator signatures (`src/server/story/generate.ts`):

```ts
suggestTurningPoints(leaderName: string, chain?: ChainModel[]):
  Promise<{ recognized: false } | { recognized: true; leader: Leader; turningPoints: TurningPoint[]; generation: Generation }>
writeOpening(input: { leader: Leader; turningPoint: TurningPoint }, chain?: ChainModel[]):
  Promise<{ narrative: string; generation: Generation }>
writeContinuation(input: { leader: Leader; turningPoint: TurningPoint; turns: { narrative: string; decision: string }[] }, chain?: ChainModel[]):
  Promise<{ narrative: string; generation: Generation }>
// Generation = { model: string; inputTokens: number; outputTokens: number }
// chain ?? modelChain() runs after input validation, so invalid input wins over a configuration error
```

### 8. Smoke script on `tsx`

`scripts/story-smoke.ts`, run by `npm run smoke:story` (`tsx scripts/story-smoke.ts`). It loads `.env.local` with `process.loadEnvFile`, as `drizzle.config.ts` does, then:

1. requests turning points for a fixed list — two famous leaders, one lesser-known, one nonsense string, one prompt-injection string — and prints each result;
2. plays one full story for the first leader with three canned decisions, one of them an off-topic instruction, and prints every narrative with its word count, model and token counts.

An optional argument `--model <provider:modelId>` narrows the chain to one model, so each fallback model can be checked on its own. About nine calls per run. The script exits with a non-zero code when any call fails.

`tsx` is added as a dev dependency because the script imports modules that use the `@/` path alias, which plain Node type-stripping does not resolve. *Alternative considered:* running the script through Vitest, which resolves the alias, but a test runner is an awkward host for output meant to be read.

### Schema and migration impact

None. This change touches no table and generates no migration.

## Risks / Trade-offs

- **[Wrong facts in turning points and in the epilogue's "what really happened"]** The top model produced a wrong year in 2 of 7 sampled answers. → The prompt asks for widely documented events, forbids a point the model is unsure of and prefers "not recognized" to fewer than two points; temperature is 0.2; the smoke run prints results for a manual fact check; the README states the limit. Grounding in an external source is a separate change, not part of this one.
- **[A minimum of two turning points pushes a model to pad its answer, or to return one point against the instruction]** → The prompt gives "not recognized" as the way out, so a lesser-known leader is refused rather than padded. A one-point answer fails validation and the next model is tried; when every model does it the caller gets "LLM unavailable" instead of a one-point story. Accepted: the challenge asks for 2-3 turning points of a well-known leader, and such a leader has at least two.
- **[Qwen allows only 1,000 output tokens per minute]** As the second model it can carry roughly one or two calls a minute. → Reasoning is disabled on it and output is capped at 700 tokens; the third model takes over when it refuses.
- **[A weaker fallback model writes worse prose or misses the word count]** → Accepted: a mediocre turn is better than an error. The stored model name makes it visible which model wrote a turn.
- **[A bug in our own parsing is classified as `unknown` and hidden behind `LlmUnavailableError`]** → Every failure is logged with its kind; unit tests cover the parse paths.
- **[Worst case latency is 3 × 15 s]** → Far below the 300 s function limit; real calls take about a second.
- **[Model ids and limits on the free tier change]** → Model families are matched by prefix, unknown models get no reasoning option, and the chain is configuration, not code.
- **[Prompt injection through a decision]** → Delimiters, bracket stripping and instructions reduce it but cannot exclude it. The blast radius is one story's text, shown only to the visitor who typed it and rendered as plain text.
