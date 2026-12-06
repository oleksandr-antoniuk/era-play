import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./store";

describe("isUniqueViolation", () => {
  it("detects a bare driver error", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
  });

  it("detects the code in the cause chain", () => {
    expect(isUniqueViolation(new Error("wrapped", { cause: { code: "23505" } }))).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation(new Error("plain"))).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });
});
