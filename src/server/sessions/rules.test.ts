import { describe, expect, it } from "vitest";
import {
  chooseBodySchema,
  createBodySchema,
  decisionBodySchema,
  planChoice,
  planDecision,
  toStoryDto,
  toSummaryDto,
  type SessionState,
} from "./rules";

const points = [
  { title: "Appointed CEO", year: 2011, summary: "a" },
  { title: "Services push", year: 2016, summary: "b" },
];
const session = (overrides: Partial<SessionState> = {}): SessionState => ({
  status: "choosing",
  chosenPointIndex: null,
  turningPoints: points,
  ...overrides,
});
const active = (chosenPointIndex = 0) => session({ status: "active", chosenPointIndex });
const finished = (chosenPointIndex = 0) => session({ status: "finished", chosenPointIndex });

describe("request schemas", () => {
  it("accepts a trimmed name and ignores unknown fields", () => {
    expect(createBodySchema.parse({ leaderName: "  Tim Cook ", extra: 1 })).toEqual({
      leaderName: "Tim Cook",
    });
  });

  it("rejects bad names, indexes and decisions", () => {
    expect(createBodySchema.safeParse({ leaderName: "T" }).success).toBe(false);
    for (const pointIndex of ["1", -1, 1.5]) {
      expect(chooseBodySchema.safeParse({ pointIndex }).success).toBe(false);
      expect(decisionBodySchema.safeParse({ turnIndex: pointIndex, decision: "x" }).success).toBe(
        false,
      );
    }
    expect(decisionBodySchema.safeParse({ turnIndex: 0, decision: "x".repeat(601) }).success).toBe(
      false,
    );
    expect(decisionBodySchema.safeParse({ turnIndex: 0, decision: "   " }).success).toBe(false);
  });

  it("rejects NUL in a decision or a leader name", () => {
    expect(
      decisionBodySchema.safeParse({ turnIndex: 0, decision: "Cut costs\u0000" }).success,
    ).toBe(false);
    expect(createBodySchema.safeParse({ leaderName: "Tim\u0000Cook" }).success).toBe(false);
  });
});

describe("planChoice", () => {
  it("generates for a valid index while choosing", () => {
    expect(planChoice(session(), 1)).toEqual({ kind: "generate" });
  });

  it("refuses an index past the points in every status", () => {
    expect(planChoice(session(), 2)).toEqual({ kind: "invalid" });
    expect(planChoice(finished(), 2)).toEqual({ kind: "invalid" });
  });

  it("returns the current story for the recorded index", () => {
    expect(planChoice(active(1), 1)).toEqual({ kind: "current" });
    expect(planChoice(finished(0), 0)).toEqual({ kind: "current" });
  });

  it("conflicts on another valid index", () => {
    expect(planChoice(active(0), 1)).toEqual({ kind: "conflict" });
    expect(planChoice(finished(0), 1)).toEqual({ kind: "conflict" });
  });
});

describe("planDecision", () => {
  const turn = (idx: number, decision: string | null = null) => ({ idx, decision });

  it("conflicts while choosing", () => {
    expect(planDecision(session(), [], 0, "go")).toEqual({ kind: "conflict" });
  });

  it("generates for the undecided last turn", () => {
    expect(planDecision(active(), [turn(0)], 0, "go")).toEqual({ kind: "generate", finishes: false });
    const turns = [turn(0, "a"), turn(1, "b"), turn(2)];
    expect(planDecision(active(), turns, 2, "go")).toEqual({ kind: "generate", finishes: true });
  });

  it("returns current for a decided turn with the same text", () => {
    expect(planDecision(active(), [turn(0, "go"), turn(1)], 0, "go")).toEqual({ kind: "current" });
    const turns = [turn(0, "a"), turn(1, "b"), turn(2, "go"), turn(3)];
    expect(planDecision(finished(), turns, 2, "go")).toEqual({ kind: "current" });
  });

  it("conflicts on a different decision, a missing turn and a finished story", () => {
    expect(planDecision(active(), [turn(0, "go"), turn(1)], 0, "other")).toEqual({
      kind: "conflict",
    });
    expect(planDecision(active(), [turn(0, "go"), turn(1)], 2, "go")).toEqual({ kind: "conflict" });
    const turns = [turn(0, "a"), turn(1, "b"), turn(2, "c"), turn(3)];
    expect(planDecision(finished(), turns, 3, "go")).toEqual({ kind: "conflict" });
  });
});

describe("DTO mappers", () => {
  const row = {
    id: "id",
    status: "active" as const,
    leaderName: "Tim Cook",
    leaderRole: "CEO",
    turningPoints: points,
    chosenPointIndex: 1,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-02T00:00:00Z"),
  };

  it("maps a story with ordered turns and ISO timestamps", () => {
    const dto = toStoryDto(row, [
      { idx: 1, narrative: "n1", decision: null },
      { idx: 0, narrative: "n0", decision: "d0" },
    ]);
    expect(dto.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(dto.updatedAt).toBe("2026-01-02T00:00:00.000Z");
    expect(dto.turns).toEqual([
      { index: 0, narrative: "n0", decision: "d0" },
      { index: 1, narrative: "n1", decision: null },
    ]);
    expect(Object.keys(dto)).not.toContain("model");
  });

  it("maps a summary with the chosen point or null", () => {
    expect(toSummaryDto(row).turningPoint).toEqual({ title: "Services push", year: 2016 });
    expect(toSummaryDto({ ...row, status: "choosing", chosenPointIndex: null }).turningPoint).toBeNull();
  });
});
