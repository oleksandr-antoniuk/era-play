import type { ModelSpec } from "./model-spec";

export type ReasoningOptions = { groq: { reasoningEffort: "low" | "none" } };

/** `providerOptions` fragment per model family; unknown models get the provider default. */
export function reasoningOptions(
  spec: Pick<ModelSpec, "provider" | "modelId">,
): ReasoningOptions | undefined {
  if (spec.provider !== "groq") return undefined;
  if (spec.modelId.startsWith("openai/gpt-oss")) {
    return { groq: { reasoningEffort: "low" } };
  }
  if (spec.modelId.startsWith("qwen/")) {
    return { groq: { reasoningEffort: "none" } };
  }
  return undefined;
}
