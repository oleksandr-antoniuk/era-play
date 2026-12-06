import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmUnavailableError } from "@/server/llm/fallback";
import { answer, fakeModel } from "@/server/llm/testing";

const { modelChainMock, generateSpy } = vi.hoisted(() => ({
  modelChainMock: vi.fn(),
  generateSpy: vi.fn(),
}));

vi.mock("@/server/llm/models", () => ({ modelChain: modelChainMock }));
vi.mock("@/server/llm/fallback", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/llm/fallback")>();
  return {
    ...actual,
    generateWithFallback: (options: never) => {
      generateSpy(options);
      return actual.generateWithFallback(options);
    },
  };
});

const { StoryInputError } = await import("./rules");
const { suggestTurningPoints, writeContinuation, writeOpening } = await import("./generate");

const recognized = (overrides: object = {}) =>
  JSON.stringify({
    recognized: true,
    name: "Tim Cook",
    role: "CEO of Apple",
    turningPoints: [
      { title: "Appointed CEO", year: 2011, summary: "Took over from Jobs." },
      { title: "Services push", year: 2016, summary: "Grew services revenue." },
    ],
    ...overrides,
  });

const leader = { name: "Tim Cook", role: "CEO of Apple" };
const turningPoint = { title: "Appointed CEO", year: 2011, summary: "Took over from Jobs." };
const narrative = (n = 400) => "You stand in the boardroom. ".repeat(20).slice(0, n);
const turn = { narrative: narrative(), decision: "Keep the team" };

afterEach(() => {
  vi.restoreAllMocks();
  modelChainMock.mockReset();
  generateSpy.mockReset();
});

describe("suggestTurningPoints", () => {
  it("returns a recognized leader with generation data", async () => {
    const m = fakeModel("a", answer(recognized(), { usage: { input: 11, output: 22 } }));
    const result = await suggestTurningPoints("tim cook", [m.entry]);
    expect(result).toMatchObject({
      recognized: true,
      leader: { name: "Tim Cook", role: "CEO of Apple" },
      generation: { model: "groq:a", inputTokens: 11, outputTokens: 22 },
    });
    expect(result.recognized && result.turningPoints).toEqual([
      { title: "Appointed CEO", year: 2011, summary: "Took over from Jobs." },
      { title: "Services push", year: 2016, summary: "Grew services revenue." },
    ]);
    expect(m.mock.doGenerateCalls[0].temperature).toBe(0.2);
    expect(m.mock.doGenerateCalls[0].maxOutputTokens).toBe(600);
    expect(JSON.stringify(m.mock.doGenerateCalls[0].prompt)).toMatch(/canonical name/);
    expect(JSON.stringify(m.mock.doGenerateCalls[0].prompt)).toMatch(/widely documented/);
  });

  it("accepts not recognized from the first model without a generation", async () => {
    const first = fakeModel("a", answer('{"recognized": false}'));
    const second = fakeModel("b", answer(recognized()));
    const result = await suggestTurningPoints("asdf qwerty", [first.entry, second.entry]);
    expect(result).toEqual({ recognized: false });
    expect(second.mock.doGenerateCalls).toHaveLength(0);
  });

  it.each([
    ["no turning points", answer(recognized({ turningPoints: [] }))],
    [
      "a future year",
      answer(
        recognized({
          turningPoints: [
            { title: "t", year: new Date().getUTCFullYear() + 1, summary: "s" },
            { title: "t", year: 2000, summary: "s" },
          ],
        }),
      ),
    ],
    ["non-JSON text", answer("Sure! Here is Tim Cook")],
    ["a content-filter finish", answer(recognized(), { finishReason: "content-filter" })],
  ])("moves on after %s", async (_name, bad) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = fakeModel("a", bad);
    const second = fakeModel("b", answer(recognized()));
    const result = await suggestTurningPoints("tim cook", [first.entry, second.entry]);
    expect(result).toMatchObject({ recognized: true, generation: { model: "groq:b" } });
  });

  const onePoint = () => answer(recognized({ turningPoints: [turningPoint] }));

  it("moves on after a single turning point", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = fakeModel("a", onePoint());
    const second = fakeModel("b", answer(recognized()));
    const result = await suggestTurningPoints("tim cook", [first.entry, second.entry]);
    expect(result).toMatchObject({ recognized: true, generation: { model: "groq:b" } });
    expect(result.recognized && result.turningPoints).toHaveLength(2);
  });

  it("throws LlmUnavailableError when every model gives a single turning point", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = fakeModel("a", onePoint());
    const b = fakeModel("b", onePoint());
    await expect(suggestTurningPoints("tim cook", [a.entry, b.entry])).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
  });

  it("rejects a one-character name before touching the chain", async () => {
    modelChainMock.mockImplementation(() => {
      throw new Error("LLM_MODELS is not set");
    });
    const m = fakeModel("a", answer(recognized()));
    await expect(suggestTurningPoints("a", [m.entry])).rejects.toBeInstanceOf(StoryInputError);
    await expect(suggestTurningPoints("a")).rejects.toBeInstanceOf(StoryInputError);
    expect(m.mock.doGenerateCalls).toHaveLength(0);
    expect(modelChainMock).not.toHaveBeenCalled();
  });

  it("surfaces a configuration error that names LLM_MODELS", async () => {
    modelChainMock.mockImplementation(() => {
      throw new Error("LLM_MODELS is not set");
    });
    const error = await suggestTurningPoints("tim cook").catch((e: unknown) => e);
    expect((error as Error).message).toMatch(/LLM_MODELS/);
    expect(error).not.toBeInstanceOf(LlmUnavailableError);
  });

  it("throws LlmUnavailableError when every model fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = fakeModel("a", answer("nope"));
    await expect(suggestTurningPoints("tim cook", [a.entry])).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
  });
});

describe("writeOpening", () => {
  it("returns the trimmed narrative with its generation", async () => {
    const m = fakeModel("a", answer(`  ${narrative()}  `, { usage: { input: 3, output: 4 } }));
    const result = await writeOpening({ leader, turningPoint }, [m.entry]);
    expect(result).toEqual({
      narrative: narrative().trim(),
      generation: { model: "groq:a", inputTokens: 3, outputTokens: 4 },
    });
    expect(m.mock.doGenerateCalls[0].temperature).toBe(0.8);
    expect(m.mock.doGenerateCalls[0].maxOutputTokens).toBe(700);
  });

  it("keeps markup untouched", async () => {
    const text = `**${narrative()}**`;
    const m = fakeModel("a", answer(text));
    expect((await writeOpening({ leader, turningPoint }, [m.entry])).narrative).toBe(text);
  });

  it.each([
    ["length", answer(narrative(), { finishReason: "length" })],
    ["content-filter", answer(narrative(), { finishReason: "content-filter" })],
    ["a short answer", answer("x".repeat(80))],
  ])("moves on after %s", async (_name, bad) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = fakeModel("a", bad);
    const second = fakeModel("b", answer(narrative()));
    const result = await writeOpening({ leader, turningPoint }, [first.entry, second.entry]);
    expect(result.generation.model).toBe("groq:b");
  });

  it("accepts a one-character leader name and rejects a 121-character role", async () => {
    const m = fakeModel("a", answer(narrative()));
    await expect(
      writeOpening({ leader: { name: "X", role: "Founder" }, turningPoint }, [m.entry]),
    ).resolves.toBeDefined();
    await expect(
      writeOpening({ leader: { name: "X", role: "r".repeat(121) }, turningPoint }, [m.entry]),
    ).rejects.toBeInstanceOf(StoryInputError);
    expect(m.mock.doGenerateCalls).toHaveLength(1);
  });

  it("throws LlmUnavailableError without a narrative when all fail", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = fakeModel("a", answer("short"));
    await expect(writeOpening({ leader, turningPoint }, [a.entry])).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
  });
});

describe("writeContinuation", () => {
  const systemOf = (m: ReturnType<typeof fakeModel>) =>
    JSON.stringify(m.mock.doGenerateCalls[0].prompt);

  it("sends continuation instructions for two turns and the epilogue for three", async () => {
    const two = fakeModel("a", answer(narrative()));
    await writeContinuation({ leader, turningPoint, turns: [turn, turn] }, [two.entry]);
    expect(systemOf(two)).toMatch(/new dilemma/);
    const three = fakeModel("a", answer(narrative()));
    await writeContinuation({ leader, turningPoint, turns: [turn, turn, turn] }, [three.entry]);
    expect(systemOf(three)).toMatch(/epilogue/);
    expect(systemOf(three)).not.toMatch(/new dilemma/);
  });

  it.each([
    ["zero turns", { turns: [] }],
    ["four turns", { turns: [turn, turn, turn, turn] }],
    ["a 601-character decision", { turns: [{ ...turn, decision: "d".repeat(601) }] }],
    ["a 2,001-character narrative", { turns: [{ ...turn, narrative: "n".repeat(2_001) }] }],
  ])("rejects %s before any model call", async (_name, overrides) => {
    const m = fakeModel("a", answer(narrative()));
    await expect(
      writeContinuation({ leader, turningPoint, ...overrides }, [m.entry]),
    ).rejects.toBeInstanceOf(StoryInputError);
    expect(m.mock.doGenerateCalls).toHaveLength(0);
  });

  it("accepts a decision of angle brackets and sends an empty delimiter", async () => {
    const m = fakeModel("a", answer(narrative()));
    await writeContinuation({ leader, turningPoint, turns: [{ ...turn, decision: "<>" }] }, [
      m.entry,
    ]);
    expect(systemOf(m)).toContain("<decision></decision>");
  });
});

describe("generators", () => {
  it("never pass timeoutMs to generateWithFallback", async () => {
    const m = fakeModel("a", answer(narrative()));
    const t = fakeModel("t", answer(recognized()));
    await suggestTurningPoints("tim cook", [t.entry]);
    await writeOpening({ leader, turningPoint }, [m.entry]);
    await writeContinuation({ leader, turningPoint, turns: [turn] }, [m.entry]);
    expect(generateSpy).toHaveBeenCalledTimes(3);
    for (const [options] of generateSpy.mock.calls) {
      expect(options).not.toHaveProperty("timeoutMs");
    }
  });
});
