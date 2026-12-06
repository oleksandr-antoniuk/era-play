import { DrizzleQueryError } from "drizzle-orm";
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

  it("logs a failed query without its bound parameters", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    log.mockClear();
    const ownerId = "0b6c8a52-3f1e-4d7a-9c2b-5e8f1a2d3c4b";
    const cause = Object.assign(new Error(`bad owner ${ownerId}`), {
      name: "NeonDbError",
      code: "57P01",
    });
    const error = new DrizzleQueryError(
      "select * from sessions where id = $1 and owner_id = $2",
      ["8d1f6e0a-2b3c-4d5e-8f9a-0b1c2d3e4f5a", ownerId],
      cause,
    );
    const response = toErrorResponse(error);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "internal", message: "Something went wrong. Please try again." },
    });
    const logged = log.mock.calls.flat();
    expect(logged.every((arg) => typeof arg === "string")).toBe(true);
    expect(logged.join(" ")).not.toContain(ownerId);
    expect(logged.join(" ")).toContain("NeonDbError(57P01)");
  });
});

describe("readJson", () => {
  const post = (body: string, contentType = "application/json") =>
    new Request("http://localhost/x", {
      method: "POST",
      headers: { "content-type": contentType },
      body,
    });

  it("returns undefined for a body that is not JSON", async () => {
    expect(await readJson(post("leaderName=Tim"))).toBeUndefined();
  });

  it("returns the parsed object", async () => {
    expect(await readJson(post('{"leaderName":"Tim"}'))).toEqual({ leaderName: "Tim" });
  });

  it("accepts application/json with parameters", async () => {
    const request = post('{"leaderName":"Tim"}', "Application/JSON; charset=utf-8");
    expect(await readJson(request)).toEqual({ leaderName: "Tim" });
  });

  it.each(["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"])(
    "returns undefined for a JSON body sent as %s",
    async (contentType) => {
      const body = '{"leaderName":"Tim Cook","p":"="}\r\n';
      expect(await readJson(post(body, contentType))).toBeUndefined();
    },
  );

  it("returns undefined when Content-Type is missing", async () => {
    const request = new Request("http://localhost/x", {
      method: "POST",
      body: new Blob(['{"leaderName":"Tim"}']),
    });
    expect(request.headers.get("content-type")).toBeNull();
    expect(await readJson(request)).toBeUndefined();
  });
});
