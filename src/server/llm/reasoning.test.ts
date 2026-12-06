import { describe, expect, it } from "vitest";
import { reasoningOptions } from "./reasoning";

describe("reasoningOptions", () => {
  it("asks gpt-oss for low effort", () => {
    expect(
      reasoningOptions({ provider: "groq", modelId: "openai/gpt-oss-120b" }),
    ).toEqual({ groq: { reasoningEffort: "low" } });
  });

  it("disables reasoning on qwen", () => {
    expect(
      reasoningOptions({ provider: "groq", modelId: "qwen/qwen3.8-27b" }),
    ).toEqual({ groq: { reasoningEffort: "none" } });
  });

  it.each([
    { provider: "google", modelId: "gemini-2.5-flash" },
    { provider: "groq", modelId: "llama-3.3-70b-versatile" },
  ] as const)("sets nothing for $provider:$modelId", (spec) => {
    expect(reasoningOptions(spec)).toBeUndefined();
  });
});
