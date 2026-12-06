import { describe, expect, it } from "vitest";
import { lengthState } from "./text";

const name = { min: 2, max: 80 };

describe("lengthState", () => {
  it("is too short below the minimum", () => {
    expect(lengthState("T", name)).toEqual({ state: "too_short", length: 1 });
  });

  it("counts the trimmed value", () => {
    expect(lengthState("  tim cook ", name)).toEqual({ state: "ok", length: 8 });
  });

  it("treats only spaces as empty", () => {
    expect(lengthState("     ", { min: 1, max: 600 })).toEqual({ state: "too_short", length: 0 });
  });

  it("accepts the maximum and refuses one more", () => {
    const limits = { min: 1, max: 600 };
    expect(lengthState("a".repeat(600), limits).state).toBe("ok");
    expect(lengthState("a".repeat(601), limits)).toEqual({ state: "too_long", length: 601 });
  });

  it("ignores trailing spaces beyond the maximum", () => {
    expect(lengthState("a".repeat(600) + "   ", { min: 1, max: 600 }).state).toBe("ok");
  });
});
