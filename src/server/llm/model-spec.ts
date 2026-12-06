export const LLM_PROVIDERS = ["groq", "google"] as const;

export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export type ModelSpec = { provider: LlmProvider; modelId: string };

function isProvider(value: string): value is LlmProvider {
  return (LLM_PROVIDERS as readonly string[]).includes(value);
}

/** The `provider:modelId` identifier used in results, errors and logs. */
export function modelLabel(spec: Pick<ModelSpec, "provider" | "modelId">): string {
  return `${spec.provider}:${spec.modelId}`;
}

/**
 * Parses `LLM_MODELS`: a comma-separated, priority-ordered list of `provider:modelId`.
 * Only the first colon separates the provider, so model ids may contain `:` or `/`.
 * A repeated entry is rejected: each model gets one attempt per request.
 */
export function parseModelChain(raw: string): ModelSpec[] {
  const specs = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const separator = entry.indexOf(":");
      const provider = entry.slice(0, separator);
      const modelId = entry.slice(separator + 1);
      if (separator < 1 || !modelId || !isProvider(provider)) {
        throw new Error(
          `Invalid LLM_MODELS entry "${entry}": expected "<${LLM_PROVIDERS.join("|")}>:<modelId>"`,
        );
      }
      return { provider, modelId };
    });

  if (specs.length === 0) throw new Error("LLM_MODELS lists no models");
  const seen = new Set<string>();
  for (const spec of specs) {
    const label = modelLabel(spec);
    if (seen.has(label)) throw new Error(`LLM_MODELS lists "${label}" more than once`);
    seen.add(label);
  }
  return specs;
}
