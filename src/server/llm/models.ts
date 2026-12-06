import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";
import { serverEnv } from "@/server/env";
import { parseModelChain, type LlmProvider, type ModelSpec } from "./model-spec";

export type ChainModel = ModelSpec & { model: LanguageModel };

const API_KEY_ENV = {
  groq: "GROQ_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
} as const satisfies Record<LlmProvider, string>;

export function configuredModelSpecs(): ModelSpec[] {
  const { LLM_MODELS } = serverEnv();
  if (!LLM_MODELS) throw new Error("LLM_MODELS is not set");
  return parseModelChain(LLM_MODELS);
}

/** Models in fallback order: callers try the next one when a call fails (e.g. a 429 on a free-tier quota). */
export function modelChain(): ChainModel[] {
  const env = serverEnv();

  return configuredModelSpecs().map((spec) => {
    const apiKey = env[API_KEY_ENV[spec.provider]];
    if (!apiKey) {
      throw new Error(
        `${API_KEY_ENV[spec.provider]} is not set but LLM_MODELS uses ${spec.provider}:${spec.modelId}`,
      );
    }
    const model =
      spec.provider === "groq"
        ? createGroq({ apiKey })(spec.modelId)
        : createGoogleGenerativeAI({ apiKey })(spec.modelId);
    return { ...spec, model };
  });
}
