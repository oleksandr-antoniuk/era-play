import { describe, expect, it } from "vitest";
import {
  continuationInputSchema,
  decisionSchema,
  leaderSchema,
  narrativeSchema,
  openingInputSchema,
  turningPointsAnswerSchema,
  typedNameSchema,
  parseInput,
  StoryInputError,
} from "./rules";

const point = (overrides: object = {}) => ({
  title: "Appointed CEO",
  year: 2011,
  summary: "Took over from Steve Jobs.",
  ...overrides,
});
const recognized = (overrides: object = {}) => ({
  recognized: true,
  name: "Tim Cook",
  role: "CEO of Apple",
  turningPoints: [point(), point({ title: "Supply chain", year: 1998 })],
  ...overrides,
});
const ok = (value: unknown) => turningPointsAnswerSchema.safeParse(value).success;
const nextYear = new Date().getUTCFullYear() + 1;

describe("turningPointsAnswerSchema", () => {
  it("accepts a valid recognized answer and trims text", () => {
    const result = turningPointsAnswerSchema.parse(
      recognized({ name: "  Tim Cook  ", role: " CEO " }),
    );
    expect(result).toMatchObject({ recognized: true, name: "Tim Cook", role: "CEO" });
  });

  it("accepts two or three turning points only", () => {
    expect(ok(recognized({ turningPoints: [] }))).toBe(false);
    expect(ok(recognized({ turningPoints: [point()] }))).toBe(false);
    expect(ok(recognized({ turningPoints: Array(2).fill(point()) }))).toBe(true);
    expect(ok(recognized({ turningPoints: Array(3).fill(point()) }))).toBe(true);
    expect(ok(recognized({ turningPoints: Array(4).fill(point()) }))).toBe(false);
  });

  it("limits the year to 1700 through the current UTC year", () => {
    expect(ok(recognized({ turningPoints: [point({ year: nextYear }), point()] }))).toBe(false);
    expect(ok(recognized({ turningPoints: [point({ year: 1699 }), point()] }))).toBe(false);
    expect(ok(recognized({ turningPoints: [point({ year: 1700 }), point()] }))).toBe(true);
  });

  it("reads a numeric string year as a number", () => {
    const result = turningPointsAnswerSchema.parse(
      recognized({ turningPoints: [point({ year: "2011" }), point()] }),
    );
    expect(result.recognized && result.turningPoints[0].year).toBe(2011);
  });

  it.each([["false"], ["true"], [null], [undefined]])(
    "rejects recognized = %j",
    (value) => {
      expect(ok({ ...recognized(), recognized: value })).toBe(false);
    },
  );

  it("rejects a missing recognized field", () => {
    const answer: Record<string, unknown> = recognized();
    delete answer.recognized;
    expect(ok(answer)).toBe(false);
  });

  it("reduces recognized:false with stray fields to not recognized", () => {
    expect(turningPointsAnswerSchema.parse({ ...recognized(), recognized: false })).toEqual({
      recognized: false,
    });
  });

  it("enforces field limits", () => {
    expect(ok(recognized({ role: "r".repeat(121) }))).toBe(false);
    expect(ok(recognized({ name: "" }))).toBe(false);
    expect(
      ok(recognized({ turningPoints: [point({ title: "t".repeat(121) }), point()] })),
    ).toBe(false);
    expect(
      ok(recognized({ turningPoints: [point({ summary: "s".repeat(301) }), point()] })),
    ).toBe(false);
  });
});

describe("input limits", () => {
  it("typed name is 2-80 characters", () => {
    expect(typedNameSchema.safeParse("a").success).toBe(false);
    expect(typedNameSchema.safeParse("a".repeat(80)).success).toBe(true);
    expect(typedNameSchema.safeParse("a".repeat(81)).success).toBe(false);
  });

  it("canonical leader name may be one character", () => {
    expect(leaderSchema.safeParse({ name: "X", role: "Founder" }).success).toBe(true);
  });

  it("decision is 1-600 UTF-16 code units", () => {
    expect(decisionSchema.safeParse("").success).toBe(false);
    expect(decisionSchema.safeParse("a".repeat(601)).success).toBe(false);
    expect(decisionSchema.safeParse("😀".repeat(300)).success).toBe(true);
    expect(decisionSchema.safeParse("😀".repeat(301)).success).toBe(false);
  });

  it("narrative is 300-2000 characters", () => {
    expect(narrativeSchema.safeParse("n".repeat(299)).success).toBe(false);
    expect(narrativeSchema.safeParse("n".repeat(300)).success).toBe(true);
    expect(narrativeSchema.safeParse("n".repeat(2_001)).success).toBe(false);
  });

  it("rejects a role or title over its limit", () => {
    const leader = { name: "A", role: "r".repeat(121) };
    expect(openingInputSchema.safeParse({ leader, turningPoint: point() }).success).toBe(false);
    expect(
      openingInputSchema.safeParse({
        leader: { name: "A", role: "r" },
        turningPoint: point({ title: "t".repeat(121) }),
      }).success,
    ).toBe(false);
  });

  it("turns: 1-3, each with a decision", () => {
    const turn = { narrative: "n".repeat(300), decision: "do it" };
    const input = (turns: unknown[]) => ({
      leader: { name: "A", role: "r" },
      turningPoint: point(),
      turns,
    });
    expect(continuationInputSchema.safeParse(input([])).success).toBe(false);
    expect(continuationInputSchema.safeParse(input(Array(3).fill(turn))).success).toBe(true);
    expect(continuationInputSchema.safeParse(input(Array(4).fill(turn))).success).toBe(false);
    expect(
      continuationInputSchema.safeParse(input([{ narrative: turn.narrative }])).success,
    ).toBe(false);
  });
});

describe("parseInput", () => {
  it("throws StoryInputError", () => {
    expect(() => parseInput(typedNameSchema, "a")).toThrow(StoryInputError);
  });

  it("returns trimmed data", () => {
    expect(parseInput(typedNameSchema, "  Tim Cook ")).toBe("Tim Cook");
  });
});
