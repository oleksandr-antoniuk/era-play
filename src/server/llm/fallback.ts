import {
  APICallError,
  generateText,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
} from "ai";
import { modelLabel } from "./model-spec";
import type { ChainModel } from "./models";
import { reasoningOptions } from "./reasoning";

export const ATTEMPT_TIMEOUT_MS = 15_000;

export type FailureKind =
  | "rate_limited"
  | "provider_error"
  | "timeout"
  | "invalid_output"
  | "unknown";

export type Failure = { model: string; kind: FailureKind };

/** Thrown by a `parse` callback to reject a model's answer. */
export class InvalidOutputError extends Error {
  constructor(message = "invalid model output") {
    super(message);
    this.name = "InvalidOutputError";
  }
}

export class LlmUnavailableError extends Error {
  constructor(readonly failures: Failure[]) {
    super(
      `LLM unavailable: ${failures.map((f) => `${f.model} (${f.kind})`).join(", ")}`,
    );
    this.name = "LlmUnavailableError";
  }
}

function isAbort(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

// Groq validates JSON mode output on its side and answers non-JSON with this HTTP 400 instead of the text.
const PROVIDER_JSON_REJECTION = "json_validate_failed";

export function classifyFailure(error: unknown): FailureKind {
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429) return "rate_limited";
    if (error.statusCode === 400 && error.responseBody?.includes(PROVIDER_JSON_REJECTION)) {
      return "invalid_output";
    }
    return "provider_error";
  }
  if (isAbort(error)) return "timeout";
  if (
    error instanceof InvalidOutputError ||
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error)
  ) {
    return "invalid_output";
  }
  return "unknown";
}

export type GenerateWithFallbackOptions<T> = {
  chain: ChainModel[];
  system: string;
  prompt: string;
  /** Provider JSON mode; `parse` then receives the parsed JSON value instead of text. */
  json?: boolean;
  maxOutputTokens: number;
  temperature: number;
  timeoutMs?: number;
  parse: (answer: { value: unknown; finishReason: string }) => T;
};

export type GenerateWithFallbackResult<T> = {
  value: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
};

/** The only caller of `generateText`: one attempt per model, in chain order. */
export async function generateWithFallback<T>(
  options: GenerateWithFallbackOptions<T>,
): Promise<GenerateWithFallbackResult<T>> {
  const { chain, timeoutMs = ATTEMPT_TIMEOUT_MS } = options;
  if (chain.length === 0) throw new Error("model chain is empty");

  const failures: Failure[] = [];
  for (const entry of chain) {
    const model = modelLabel(entry);
    try {
      const result = await generateText({
        model: entry.model,
        system: options.system,
        prompt: options.prompt,
        maxOutputTokens: options.maxOutputTokens,
        temperature: options.temperature,
        maxRetries: 0,
        timeout: timeoutMs,
        providerOptions: reasoningOptions(entry),
        ...(options.json ? { output: Output.json() } : {}),
      });
      const value = options.parse({
        value: options.json ? result.output : result.text,
        finishReason: result.finishReason,
      });
      return {
        value,
        model,
        inputTokens: result.usage.inputTokens ?? 0,
        outputTokens: result.usage.outputTokens ?? 0,
      };
    } catch (error) {
      const kind = classifyFailure(error);
      const status = APICallError.isInstance(error) ? error.statusCode : undefined;
      console.warn(
        `LLM attempt failed: model=${model} kind=${kind}${status ? ` status=${status}` : ""}`,
      );
      failures.push({ model, kind });
    }
  }
  throw new LlmUnavailableError(failures);
}
