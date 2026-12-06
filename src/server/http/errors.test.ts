import { describe, expect, it, vi } from "vitest";
import { LlmUnavailableError } from "@/server/llm/fallback";
import { StoryInputError } from "@/server/story/rules";
import { ApiError, readJson, toErrorResponse, type ErrorCode } from "./errors";

const STATUS: Record<Exclude<ErrorCode, "llm_unavailable" | "internal">, number> = {
  invalid_input: 400,
  not_found: 404,
  conflict: 409,
  unknown_leader: 422,
  rate_limited: 429,
};

describe("toErrorResponse", () => {
  it.each(Object.entries(STATUS))("maps %s to %i", async (code, status) => {
    const response = toErrorResponse(new ApiError(code as ErrorCode));
    expect(response.status).toBe(status);
    const body = await response.json();
    expect(body.error.code).toBe(code);
    expect(typeof body.error.message).toBe("string");
  });

  it("maps LlmUnavailableError to 503", async () => {
    const response = toErrorResponse(new LlmUnavailableError([]));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("llm_unavailable");
  });

  it("hides the details of unexpected errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const error of [new StoryInputError("secret detail"), new Error("secret detail")]) {
      const response = toErrorResponse(error);
      expect(response.status).toBe(500);
      const text = JSON.stringify(await response.json());
      expect(text).toContain("internal");
      expect(text).not.toContain("secret detail");
    }
  });
});

describe("readJson", () => {
  const post = (body: string) => new Request("http://localhost/x", { method: "POST", body });

  it("returns undefined for a body that is not JSON", async () => {
    expect(await readJson(post("leaderName=Tim"))).toBeUndefined();
  });

  it("returns the parsed object", async () => {
    expect(await readJson(post('{"leaderName":"Tim"}'))).toEqual({ leaderName: "Tim" });
  });
});
