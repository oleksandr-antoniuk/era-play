import { describe, expect, it } from "vitest";
import { parseFailure, reactionTo } from "./failure";

describe("reactionTo", () => {
  it("maps every code to its reaction", () => {
    expect(reactionTo({ code: "llm_unavailable" })).toBe("retry");
    expect(reactionTo({ code: "internal" })).toBe("retry");
    expect(reactionTo({ code: "unreachable" })).toBe("retry");
    expect(reactionTo({ code: "unknown_leader" })).toBe("fix_input");
    expect(reactionTo({ code: "invalid_input" })).toBe("fix_input");
    expect(reactionTo({ code: "rate_limited" })).toBe("fix_input");
    expect(reactionTo({ code: "conflict" })).toBe("reload");
    expect(reactionTo({ code: "not_found" })).toBe("missing");
  });
});

describe("parseFailure", () => {
  const unreachable = {
    code: "unreachable",
    message: "Could not reach the server. Please try again.",
  };

  it("keeps the API's code and message", () => {
    const message = "The narrator is unavailable right now. Please try again.";
    expect(parseFailure({ error: { code: "llm_unavailable", message } })).toEqual({
      code: "llm_unavailable",
      message,
    });
  });

  it.each([
    ["undefined", undefined],
    ["html", "<html>502 Bad Gateway</html>"],
    ["empty object", {}],
    ["unknown code", { error: { code: "nope", message: "x" } }],
    ["inherited key as code", { error: { code: "toString", message: "x" } }],
    ["missing message", { error: { code: "conflict" } }],
    ["empty message", { error: { code: "conflict", message: "" } }],
  ])("returns unreachable for %s", (_name, body) => {
    expect(parseFailure(body)).toEqual(unreachable);
  });
});
