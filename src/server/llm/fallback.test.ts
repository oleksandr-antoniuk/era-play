import { format } from "node:util";
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";

const { generateTextSpy } = vi.hoisted(() => ({ generateTextSpy: vi.fn() }));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    generateText: (options: Parameters<typeof actual.generateText>[0]) => {
      generateTextSpy(options);
      return actual.generateText(options);
    },
  };
});
import {
  ATTEMPT_TIMEOUT_MS,
  classifyFailure,
  generateWithFallback,
  InvalidOutputError,
  LlmUnavailableError,
} from "./fallback";
import { answer, fakeModel } from "./testing";

const apiError = (statusCode: number, isRetryable = false, responseBody?: string) =>
  new APICallError({
    message: "boom",
    url: "https://example.test",
    requestBodyValues: {},
    statusCode,
    isRetryable,
    responseBody,
  });

const groqJsonRejection = (failedGeneration: string) =>
  apiError(
    400,
    false,
    JSON.stringify({
      error: {
        message: "Failed to generate JSON.",
        type: "invalid_request_error",
        code: "json_validate_failed",
        failed_generation: failedGeneration,
      },
    }),
  );

/** What console.warn would print, including the own properties and cause of any Error argument. */
const printed = (warn: { mock: { calls: unknown[][] } }) =>
  warn.mock.calls.map((args) => format(...args)).join("\n");

const base = {
  system: "sys",
  prompt: "user prompt",
  maxOutputTokens: 100,
  temperature: 0.5,
  parse: ({ value }: { value: unknown }) => String(value),
};

afterEach(() => {
  vi.restoreAllMocks();
  generateTextSpy.mockReset();
});

describe("classifyFailure", () => {
  it.each([
    ["429 APICallError", apiError(429), "rate_limited"],
    ["500 APICallError", apiError(500), "provider_error"],
    ["400 APICallError", apiError(400, false, '{"error":{"code":"invalid_request"}}'), "provider_error"],
    ["Groq JSON mode rejection", groqJsonRejection("not json"), "invalid_output"],
    ["timeout", new DOMException("t", "TimeoutError"), "timeout"],
    ["abort", new DOMException("a", "AbortError"), "timeout"],
    ["InvalidOutputError", new InvalidOutputError(), "invalid_output"],
    [
      "NoObjectGeneratedError",
      new NoObjectGeneratedError({
        message: "x",
        response: { id: "1", timestamp: new Date(), modelId: "m" },
        usage: {
          inputTokens: 1,
          outputTokens: 1,
          totalTokens: 2,
          inputTokenDetails: {},
          outputTokenDetails: {},
        } as never,
        finishReason: "stop",
      }),
      "invalid_output",
    ],
    ["NoOutputGeneratedError", new NoOutputGeneratedError(), "invalid_output"],
    ["plain Error", new Error("x"), "unknown"],
  ])("%s", (_name, error, kind) => {
    expect(classifyFailure(error)).toBe(kind);
  });
});

describe("generateWithFallback", () => {
  it("returns the first answer and does not call later models", async () => {
    const first = fakeModel("a", answer("one", { usage: { input: 5, output: 7 } }));
    const second = fakeModel("b", answer("two"));
    const result = await generateWithFallback({
      ...base,
      chain: [first.entry, second.entry],
    });
    expect(result).toEqual({
      value: "one",
      model: "groq:a",
      inputTokens: 5,
      outputTokens: 7,
    });
    expect(second.mock.doGenerateCalls).toHaveLength(0);
  });

  it("falls through to the second model", async () => {
    const first = fakeModel("a", () => Promise.reject(apiError(429)));
    const second = fakeModel("b", answer("two"));
    const third = fakeModel("c", answer("three"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await generateWithFallback({
      ...base,
      chain: [first.entry, second.entry, third.entry],
    });
    expect(result.model).toBe("groq:b");
    expect(third.mock.doGenerateCalls).toHaveLength(0);
  });

  it("calls a model once even when the error is retryable", async () => {
    const first = fakeModel("a", () => Promise.reject(apiError(500, true)));
    const second = fakeModel("b", answer("two"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await generateWithFallback({ ...base, chain: [first.entry, second.entry] });
    expect(first.mock.doGenerateCalls).toHaveLength(1);
  });

  it("reports 0 for token counts the provider leaves undefined", async () => {
    const m = fakeModel("a", answer("x", { usage: {} }));
    const result = await generateWithFallback({ ...base, chain: [m.entry] });
    expect(result).toMatchObject({ inputTokens: 0, outputTokens: 0 });
  });

  it("sends each model its own reasoning option", async () => {
    const gpt = fakeModel("openai/gpt-oss-120b", () => Promise.reject(apiError(429)));
    const qwen = fakeModel("qwen/qwen3.8-27b", () => Promise.reject(apiError(429)));
    const gemini = fakeModel("gemini-x", answer("ok"), "google");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await generateWithFallback({
      ...base,
      chain: [gpt.entry, qwen.entry, gemini.entry],
    });
    expect(gpt.mock.doGenerateCalls[0].providerOptions).toEqual({
      groq: { reasoningEffort: "low" },
    });
    expect(qwen.mock.doGenerateCalls[0].providerOptions).toEqual({
      groq: { reasoningEffort: "none" },
    });
    expect(gemini.mock.doGenerateCalls[0].providerOptions).toBeUndefined();
  });

  it("passes parsed JSON to parse in json mode", async () => {
    const m = fakeModel("a", answer('{"n":1}'));
    const result = await generateWithFallback({
      ...base,
      json: true,
      parse: ({ value }) => value,
      chain: [m.entry],
    });
    expect(result.value).toEqual({ n: 1 });
    expect(m.mock.doGenerateCalls[0].responseFormat).toMatchObject({ type: "json" });
  });

  it("moves on when parse rejects", async () => {
    const first = fakeModel("a", answer("bad"));
    const second = fakeModel("b", answer("good"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await generateWithFallback({
      ...base,
      parse: ({ value }) => {
        if (value === "bad") throw new InvalidOutputError();
        return String(value);
      },
      chain: [first.entry, second.entry],
    });
    expect(result.model).toBe("groq:b");
  });

  it("classifies a TypeError from parse as unknown and moves on", async () => {
    const first = fakeModel("a", answer("x"));
    const second = fakeModel("b", answer("y"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let calls = 0;
    const result = await generateWithFallback({
      ...base,
      parse: ({ value }) => {
        if (calls++ === 0) throw new TypeError("oops");
        return String(value);
      },
      chain: [first.entry, second.entry],
    });
    expect(result.model).toBe("groq:b");
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("kind=unknown"));
  });

  it("abandons a model that does not answer within timeoutMs", async () => {
    const slow = fakeModel(
      "slow",
      (options) =>
        new Promise((_resolve, reject) => {
          options.abortSignal?.addEventListener("abort", () =>
            reject(options.abortSignal?.reason ?? new DOMException("a", "AbortError")),
          );
        }),
    );
    const fast = fakeModel("fast", answer("ok"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await generateWithFallback({
      ...base,
      timeoutMs: 30,
      chain: [slow.entry, fast.entry],
    });
    expect(result.model).toBe("groq:fast");
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("model=groq:slow kind=timeout"),
    );
  });

  it("defaults the attempt timeout to 15 seconds", async () => {
    const m = fakeModel("a", answer("ok"));
    await generateWithFallback({ ...base, chain: [m.entry] });
    expect(ATTEMPT_TIMEOUT_MS).toBe(15_000);
    expect(generateTextSpy).toHaveBeenCalledWith(expect.objectContaining({ timeout: 15_000 }));
  });

  it("throws LlmUnavailableError listing every failure in order", async () => {
    const a = fakeModel("a", () => Promise.reject(apiError(429)));
    const b = fakeModel("b", () => Promise.reject(apiError(500)));
    const c = fakeModel("c", answer("bad"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = await generateWithFallback({
      ...base,
      parse: () => {
        throw new InvalidOutputError();
      },
      chain: [a.entry, b.entry, c.entry],
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmUnavailableError);
    expect((error as LlmUnavailableError).failures).toEqual([
      { model: "groq:a", kind: "rate_limited" },
      { model: "groq:b", kind: "provider_error" },
      { model: "groq:c", kind: "invalid_output" },
    ]);
  });

  it("throws a plain error for an empty chain", async () => {
    const error = await generateWithFallback({ ...base, chain: [] }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LlmUnavailableError);
    expect((error as Error).message).toMatch(/chain is empty/);
  });

  describe("logging", () => {
    it("logs model, kind and status without the prompt", async () => {
      const a = fakeModel("a", () => Promise.reject(apiError(429)));
      const b = fakeModel("b", answer("ok"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await generateWithFallback({
        ...base,
        prompt: "SECRET-PROMPT-MARKER",
        chain: [a.entry, b.entry],
      });
      const logged = printed(warn);
      expect(logged).toContain("model=groq:a");
      expect(logged).toContain("kind=rate_limited");
      expect(logged).toContain("status=429");
      expect(logged).not.toContain("SECRET-PROMPT-MARKER");
    });

    it("does not log a rejected answer", async () => {
      const a = fakeModel("a", answer("ANSWER-MARKER"));
      const b = fakeModel("b", answer("fine"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await generateWithFallback({
        ...base,
        parse: ({ value }) => {
          if (String(value).includes("ANSWER-MARKER")) throw new InvalidOutputError();
          return String(value);
        },
        chain: [a.entry, b.entry],
      });
      const logged = printed(warn);
      expect(logged).toContain("model=groq:a kind=invalid_output");
      expect(logged).not.toContain("ANSWER-MARKER");
    });

    it("classifies non-JSON in JSON mode as invalid_output without logging it", async () => {
      const a = fakeModel("a", answer("not json JSON-MARKER"));
      const b = fakeModel("b", answer('{"ok":true}'));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const result = await generateWithFallback({
        ...base,
        json: true,
        parse: ({ value }) => value,
        chain: [a.entry, b.entry],
      });
      expect(result.model).toBe("groq:b");
      const logged = printed(warn);
      expect(logged).toContain("model=groq:a kind=invalid_output");
      expect(logged).not.toContain("JSON-MARKER");
    });

    it("classifies a provider-side JSON rejection as invalid_output without logging it", async () => {
      const a = fakeModel("a", () => Promise.reject(groqJsonRejection("not json JSON-MARKER")));
      const b = fakeModel("b", answer('{"ok":true}'));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const result = await generateWithFallback({
        ...base,
        json: true,
        parse: ({ value }) => value,
        chain: [a.entry, b.entry],
      });
      expect(result.model).toBe("groq:b");
      const logged = printed(warn);
      expect(logged).toContain("model=groq:a kind=invalid_output status=400");
      expect(logged).not.toContain("JSON-MARKER");
    });
  });
});
