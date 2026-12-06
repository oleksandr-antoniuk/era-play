import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModel } from "ai";
import { serverEnv, type ServerEnv } from "@/server/env";
import { modelLabel, parseModelChain, type LlmProvider, type ModelSpec } from "./model-spec";

export type ChainModel = ModelSpec & { model: LanguageModel };

type Provider = {
  apiKeyEnv: keyof ServerEnv;
  create: (apiKey: string, modelId: string) => LanguageModel;
};

const PROVIDERS: Record<LlmProvider, Provider> = {
  groq: {
    apiKeyEnv: "GROQ_API_KEY",
    create: (apiKey, modelId) => createGroq({ apiKey })(modelId),
  },
  google: {
    apiKeyEnv: "GOOGLE_GENERATIVE_AI_API_KEY",
    create: (apiKey, modelId) => createGoogleGenerativeAI({ apiKey })(modelId),
  },
};

export function configuredModelSpecs(): ModelSpec[] {
  const { LLM_MODELS } = serverEnv();
  if (!LLM_MODELS) throw new Error("LLM_MODELS is not set");
  return parseModelChain(LLM_MODELS);
}

/** Models in fallback order: callers try the next one when a call fails (e.g. a 429 on a free-tier quota). */
export function modelChain(): ChainModel[] {
  const env = serverEnv();

  return configuredModelSpecs().map((spec) => {
    const provider = PROVIDERS[spec.provider];
    const apiKey = env[provider.apiKeyEnv];
    if (!apiKey) {
      throw new Error(
        `${provider.apiKeyEnv} is not set but LLM_MODELS uses ${modelLabel(spec)}`,
      );
    }
    return { ...spec, model: provider.create(apiKey, spec.modelId) };
  });
}
