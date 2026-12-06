import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerEnv } from "@/server/env";

const { envMock } = vi.hoisted(() => ({ envMock: vi.fn<() => ServerEnv>() }));

vi.mock("@/server/env", () => ({ serverEnv: envMock }));

const { configuredModelSpecs, modelChain } = await import("./models");

afterEach(() => envMock.mockReset());

describe("modelChain", () => {
  it("names LLM_MODELS when it is not set", () => {
    envMock.mockReturnValue({ GROQ_API_KEY: "k" });
    expect(() => modelChain()).toThrow(/LLM_MODELS is not set/);
    expect(() => configuredModelSpecs()).toThrow(/LLM_MODELS is not set/);
  });

  it("names the missing API key of a listed provider", () => {
    envMock.mockReturnValue({ LLM_MODELS: "groq:a,google:b", GROQ_API_KEY: "k" });
    expect(() => modelChain()).toThrow(
      /GOOGLE_GENERATIVE_AI_API_KEY is not set but LLM_MODELS uses google:b/,
    );
  });

  it("builds every listed model in order with its provider", () => {
    envMock.mockReturnValue({
      LLM_MODELS: "groq:openai/gpt-oss-120b,google:gemini-x",
      GROQ_API_KEY: "k1",
      GOOGLE_GENERATIVE_AI_API_KEY: "k2",
    });
    const chain = modelChain();
    expect(chain.map(({ provider, modelId }) => ({ provider, modelId }))).toEqual([
      { provider: "groq", modelId: "openai/gpt-oss-120b" },
      { provider: "google", modelId: "gemini-x" },
    ]);
    expect(chain.map(({ model }) => typeof model === "object" && model.modelId)).toEqual([
      "openai/gpt-oss-120b",
      "gemini-x",
    ]);
  });
});
