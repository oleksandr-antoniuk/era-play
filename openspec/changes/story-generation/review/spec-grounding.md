<!-- requirements-hash: 7d947a9c1f10 -->

# Spec grounding: story-generation (mode: spec)

## Projects

- **era-play** (the change's own project). It is **not indexed** in `codesearch-mcp` (`list_projects` shows only arbook-backend, fix-flow-*, micros-learning, RAG, twenty), so every fact below comes from reading files on disk and searching their text. Citations use `era-play:<path>:<line>`.
- **Related projects:** none. The documents name no other system. The external contracts are the installed npm packages `ai` 7.1.1, `@ai-sdk/groq` 4.0.91, `@ai-sdk/provider`, `@ai-sdk/provider-utils` and `tsx`, read under `node_modules`.

## Contract

- `modelChain()`: returns `ChainModel[]` in `LLM_MODELS` order, where `ChainModel = ModelSpec & { model: LanguageModel }` and `ModelSpec = { provider: "groq"|"google"; modelId: string }`. It throws a plain `Error` on configuration problems. No custom error class exists. era-play:src/server/llm/models.ts:7,21-37; era-play:src/server/llm/model-spec.ts:1-5
- `configuredModelSpecs()`: throws `Error("LLM_MODELS is not set")` when the variable is unset. era-play:src/server/llm/models.ts:14-18
- `parseModelChain()`: throws `Invalid LLM_MODELS entry "<entry>": expected "<groq|google>:<modelId>"` for a malformed entry and `LLM_MODELS lists no models` for an empty list. era-play:src/server/llm/model-spec.ts:24-32
- Missing API key: `modelChain()` throws `` `${GROQ_API_KEY|GOOGLE_GENERATIVE_AI_API_KEY} is not set but LLM_MODELS uses provider:modelId` ``. The check runs inside `.map`, so the error comes before any model is used. era-play:src/server/llm/models.ts:25-30
- `serverEnv()`: parsed lazily with Zod and cached on first call. All four variables are optional, and an empty string becomes `undefined`. era-play:src/server/env.ts:3-24
- `generateWithFallback`, `reasoningOptions`, `InvalidOutputError`, `LlmUnavailableError`, `StoryInputError`, `sanitizeForPrompt`, `estimateTokens`, `build*Prompt`, `suggestTurningPoints`, `writeOpening`, `writeContinuation` and `rules.ts` constants: **none of them exist**. `src/server/story/`, `src/server/llm/fallback.ts`, `src/server/llm/reasoning.ts` and `scripts/` are absent from disk. Under `src/server/llm` there are only `model-spec.ts`, `model-spec.test.ts` and `models.ts`.
- `generateText` options in `ai` 7.1.1: `maxRetries?: number` (default 2, `0` disables retries), `abortSignal?`, and `timeout?: number | { totalMs, stepMs, … }` where a number means milliseconds. node_modules/ai/dist/index-eqhP8EHS.d.ts:1030-1050,987-994. There is also a portable `reasoning?` call setting. index-eqhP8EHS.d.ts:966-973
- `Output.json({ name?, description? })` returns `Output<JSONValue,…>` and sends `responseFormat: { type: "json" }` with no schema. If the text cannot be parsed it throws `NoObjectGeneratedError` ("could not parse the response"). node_modules/ai/dist/index.js:1238-1255; index-eqhP8EHS.d.ts:4798-4809
- With a schema-less `json` response format, Groq sends `response_format: { type: "json_object" }`. It sends `json_schema` only when a schema is present and `structuredOutputs` is on. node_modules/@ai-sdk/groq/dist/index.js:699-707
- Groq `providerOptions.groq.reasoningEffort` accepts `"none" | "default" | "low" | "medium" | "high"`. node_modules/@ai-sdk/groq/dist/index.js:146-152. An explicit `reasoningEffort` takes precedence. The portable `reasoning` setting is mapped only when `reasoningEffort` is null, and `reasoning: "none"` on a model of unknown reasoning support gives an "unsupported" warning and is dropped. groq/dist/index.js:668-686,709
- Groq catalog: it lists `openai/gpt-oss-120b` and `openai/gpt-oss-20b` (`reasoning: "always"`) and `qwen/qwen3.6-27b` (`reasoning: "optional"`). It does **not** list `qwen/qwen3.8-27b`. groq/dist/index.js:307-313,371-386
- `APICallError`: by default `isRetryable` is true for status 408, 409, 429 and ≥ 500. The status is exposed as `statusCode`. node_modules/@ai-sdk/provider/dist/index.js:69-70
- `FinishReason`: `'stop' | 'length' | 'content-filter' | 'tool-calls' | 'error' | 'interrupted' | 'other'`. index-eqhP8EHS.d.ts:139
- `LanguageModelUsage.inputTokens` and `outputTokens` are typed `number | undefined`. index-eqhP8EHS.d.ts:348-373
- `MockLanguageModelV4` is exported from `ai/test` (node_modules/ai/package.json:39; dist/test/index.d.ts:132). It records `doGenerateCalls`, and `doGenerate` may be a function, a single result or an array of results. node_modules/ai/src/test/mock-language-model-v4.ts:9-56
- `NoOutputGeneratedError`, `NoObjectGeneratedError`, `JSONParseError`, `NoContentGeneratedError`, `TypeValidationError`, `InvalidResponseDataError`, `APICallError` and `Output` are all exported from `ai`. node_modules/ai/dist/index.d.ts:1,3

## Behaviour

- **No retries with `maxRetries: 0`:** the retry wrapper rethrows abort errors at once, and with `maxRetries === 0` it rethrows the original error unwrapped (no `RetryError`). node_modules/@ai-sdk/provider-utils/dist/index.js:3871-3876
- **Timeout error shape:** a numeric `timeout` becomes `AbortSignal.timeout(ms)` merged into the call signal (node_modules/ai/dist/default-stop-condition-DMqqhFyz.js:1995-1997; ai/dist/index.js:1673-1676). Fetch errors whose name is `AbortError`, `ResponseAborted` or `TimeoutError` are passed through unwrapped, not as `APICallError`. provider-utils/dist/index.js:601-603,630-631
- **The timeout depends on the model honouring `abortSignal`:** `generateText` awaits `stepModel.doGenerate({ …, abortSignal })` directly, with no race against the signal (ai/dist/index.js:1999-2012). `MockLanguageModelV4` ignores `abortSignal` (mock-language-model-v4.ts:46-56). A mock that never resolves therefore stays pending until the test's own `doGenerate` rejects on `options.abortSignal`.
- **When JSON is parsed:** output is parsed only when `finishReason === "stop"`, or when it is not `tool-calls` and the text is non-empty (ai/dist/index.js:2380-2389). A `length` finish with partial JSON text therefore reaches the JSON parser and throws `NoObjectGeneratedError`.
- **Reading output when nothing was parsed:** `result.output` throws `NoOutputGeneratedError` when no output was parsed, for example with an empty text and a `length` finish. default-stop-condition-DMqqhFyz.js:2677-2679
- **Groq JSON-mode refusals:** a 400 `json_validate_failed` from Groq arrives as an HTTP error, which becomes an `APICallError` with status 400, not an SDK parse error. This is inferred from the failed-response path (groq/dist/index.js:722-729, `groqFailedResponseHandler`). No code in the repo shows this.
- **Missing API keys:** `GROQ_API_KEY` and `GOOGLE_GENERATIVE_AI_API_KEY` are optional in the env schema. Their absence is detected only when `modelChain()` runs. era-play:src/server/env.ts:5-6; era-play:src/server/llm/models.ts:25-30
- **Default parameters run first:** JS evaluates default parameters before the function body. In a signature `fn(input, chain = modelChain())`, `modelChain()` runs, and can throw a configuration error, before any input validation in the body. This is a language rule. The functions do not exist yet.
- **Health route:** it already reports LLM configuration on its own path. It catches a `configuredModelSpecs()` error and answers `503` with `llm.status: "error"`. era-play:src/app/api/health/route.ts:20-31,33-43
- **Vitest scope:** tests run only from `src/**/*.test.ts` in the `node` environment, with the `@` alias resolved. A test under `scripts/` would not run. era-play:vitest.config.mts:6-10
- **Typecheck scope:** `tsc` includes `**/*.ts`, so `scripts/story-smoke.ts` will be typechecked by `npm run typecheck` and `verify`. era-play:tsconfig.json:25-32
- **Existing `.env.local` loader:** `drizzle.config.ts` calls `process.loadEnvFile(".env.local")` only after `existsSync`. era-play:drizzle.config.ts:4. The project runs Node `22.x` (era-play:package.json:42-44), where `process.loadEnvFile` is available.
- **`tsx` is already installed transitively:** version 4.23.15, marked dev, required by `drizzle-kit` (`"tsx": "^4.21.0"`). It is not a direct devDependency. era-play:package-lock.json:4524,8723-8727; era-play:package.json:30-41
- **Model ids in the example chain:** `.env.example` sets `LLM_MODELS=groq:openai/gpt-oss-120b,groq:qwen/qwen3.8-27b,groq:openai/gpt-oss-20b`. era-play:.env.example:14

## Impact

- **Removed, renamed or changed:** nothing in `src/`. The change only adds files. `modelChain` and `ChainModel` are consumed unchanged. Today `models.ts` has one importer, `src/app/api/health/route.ts`, which uses `configuredModelSpecs` (era-play:src/app/api/health/route.ts:5). `model-spec.ts` is imported by `models.ts` and `model-spec.test.ts`.
- **Modified files named by the change:**
  - `package.json`: adds the `tsx` devDependency and the `smoke:story` script. Current scripts are at era-play:package.json:5-18.
  - `CLAUDE.md`: layout block at era-play:CLAUDE.md:27-34 and Conventions at :36ff.
  - `README.md`: layout at era-play:README.md:40-47, scripts table at :30-36, and the "How the results were verified" placeholder at :57-59.
- **Database:** none. `src/server/db/schema.ts` is `export {};`. era-play:src/server/db/schema.ts:1
- **Baseline specs:** `openspec/specs/` holds only `.gitkeep`, so there is no baseline capability to conflict with.
- **docs/spec.md section 8:** era-play:docs/spec.md:100-124 already describes the fallback chain, JSON mode without a schema, narrative validation of 300-2,000 characters, the 6,000-token bound, reasoning per family and delimited input.
- **docs/spec.md, other sections:** §3 sets 3 decisions, 120-180 and 150-220 words, decision 1-600 and name 2-80 (era-play:docs/spec.md:23-27). §7 maps `llm_unavailable` to 503 (:96).

## Already true

- **Configuration errors are not reported as unavailability (partly true).** `modelChain()` already throws before any model is constructed or called. The messages name the setting for each case:
  - unset chain: `LLM_MODELS is not set` (era-play:src/server/llm/models.ts:16)
  - malformed entry: `Invalid LLM_MODELS entry …` (era-play:src/server/llm/model-spec.ts:25-27)
  - empty list (era-play:src/server/llm/model-spec.ts:32)
  - missing key: `GROQ_API_KEY is not set …` (era-play:src/server/llm/models.ts:26-29)

  The distinction from "LLM unavailable" depends on code that does not exist yet.
- **Models are in priority order (the ordering input only).** `parseModelChain` keeps the configured order and `modelChain()` maps it in order. Tests cover this at era-play:src/server/llm/model-spec.test.ts:6. Nothing tries models in turn yet.
- No other Requirement or Scenario in `llm-fallback` or `story-generation` is satisfied by existing code. No generator, fallback runner, prompt builder, rules module or smoke script exists.
