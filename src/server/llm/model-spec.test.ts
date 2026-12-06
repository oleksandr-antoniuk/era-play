import { describe, expect, it } from "vitest";
import { modelLabel, parseModelChain } from "./model-spec";

describe("parseModelChain", () => {
  it("keeps priority order and tolerates whitespace", () => {
    expect(parseModelChain(" groq:model-a , google:model-b,")).toEqual([
      { provider: "groq", modelId: "model-a" },
      { provider: "google", modelId: "model-b" },
    ]);
  });

  it("splits on the first colon only", () => {
    expect(parseModelChain("groq:openai/gpt-oss-120b:free")).toEqual([
      { provider: "groq", modelId: "openai/gpt-oss-120b:free" },
    ]);
  });

  it.each(["openai:gpt", "groq:", ":model", "model-only"])(
    "rejects %j",
    (entry) => {
      expect(() => parseModelChain(entry)).toThrow(/Invalid LLM_MODELS entry/);
    },
  );

  it("rejects a model listed twice", () => {
    expect(() => parseModelChain("groq:a, google:b, groq:a")).toThrow(
      /"groq:a" more than once/,
    );
  });

  it("labels a model as provider:modelId", () => {
    expect(modelLabel({ provider: "groq", modelId: "openai/gpt-oss-120b" })).toBe(
      "groq:openai/gpt-oss-120b",
    );
  });

  it("rejects an empty list", () => {
    expect(() => parseModelChain(" , ")).toThrow(/lists no models/);
  });
});
