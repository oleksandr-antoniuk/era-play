import type { LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { ChainModel } from "./models";

type Usage = { input?: number; output?: number };

export function answer(
  text: string,
  options: { finishReason?: "stop" | "length" | "content-filter"; usage?: Usage } = {},
): LanguageModelV4GenerateResult {
  const { finishReason = "stop", usage = { input: 10, output: 20 } } = options;
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: finishReason, raw: finishReason },
    usage: {
      inputTokens: {
        total: usage.input,
        noCache: usage.input,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: { total: usage.output, text: usage.output, reasoning: undefined },
    },
    warnings: [],
  };
}

export type FakeModel = { entry: ChainModel; mock: MockLanguageModelV4 };

/** A chain entry backed by a mock; `doGenerate` may be a result, a list of results or a function. */
export function fakeModel(
  id: string,
  doGenerate: NonNullable<
    NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doGenerate"]
  >,
  provider: "groq" | "google" = "groq",
): FakeModel {
  const mock = new MockLanguageModelV4({ provider, modelId: id, doGenerate });
  return { entry: { provider, modelId: id, model: mock }, mock };
}
