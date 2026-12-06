import { describe, expect, it } from "vitest";
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core";
import { sessions, type SessionRow, type TurnRow } from "@/server/db/schema";
import { isUniqueViolation, newestFirst, toStoredStory } from "./store";

describe("toStoredStory", () => {
  const session = { id: "s1", status: "active" } as SessionRow;
  const turn = (idx: number) => ({ sessionId: "s1", idx }) as TurnRow;

  it("returns null when no session row matched", () => {
    expect(toStoredStory([])).toBeNull();
  });

  it("returns the session with no turns for a single unmatched join row", () => {
    expect(toStoredStory([{ session, turn: null }])).toEqual({ session, turns: [] });
  });

  it("collects the turns of every row in order under the one session", () => {
    const rows = [0, 1, 2].map((idx) => ({ session, turn: turn(idx) }));
    expect(toStoredStory(rows)).toEqual({ session, turns: [turn(0), turn(1), turn(2)] });
  });
});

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

describe("newestFirst", () => {
  it("orders by updated_at exactly as the owner index stores it", () => {
    const index = getTableConfig(sessions).indexes.find((i) => i.config.name === "sessions_owner_updated_idx");
    const column = index?.config.columns.find((c) => "name" in c && c.name === "updated_at");
    expect(column && "indexConfig" in column ? column.indexConfig : undefined).toMatchObject({
      order: "desc",
      nulls: "last",
    });
    expect(new PgDialect().sqlToQuery(newestFirst).sql).toBe('"sessions"."updated_at" desc nulls last');
  });
});
