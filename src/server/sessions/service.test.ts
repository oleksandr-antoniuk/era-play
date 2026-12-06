import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/http/errors";
import { LlmUnavailableError } from "@/server/llm/fallback";
import {
  chooseTurningPoint,
  createSession,
  getSession,
  listSessions,
  submitDecision,
  type SessionDeps,
} from "./service";
import { fakeStore, type FakeStore } from "./testing";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-06-10T12:00:00Z");
const HOUR = 3_600_000;

const points = [
  { title: "Appointed CEO", year: 2011, summary: "a" },
  { title: "Services push", year: 2016, summary: "b" },
];
const generation = { model: "groq:m", inputTokens: 1, outputTokens: 1 };

function setup(clock: () => Date = () => NOW) {
  const store = fakeStore();
  const generators = {
    suggestTurningPoints: vi.fn(async (name: string) =>
      name === "asdf qwerty"
        ? { recognized: false as const }
        : {
            recognized: true as const,
            leader: { name: "Tim Cook", role: "CEO of Apple" },
            turningPoints: points,
            generation,
          },
    ),
    writeOpening: vi.fn(async () => ({ narrative: "opening", generation })),
    writeContinuation: vi.fn(async (input: { turns: unknown[] }) => ({
      narrative: `turn ${input.turns.length}`,
      generation,
    })),
  };
  const deps: SessionDeps = { store, generators, now: clock };
  return { store, generators, deps };
}
type Setup = ReturnType<typeof setup>;

const generatorCalls = ({ generators }: Setup) =>
  Object.values(generators).reduce((total, fn) => total + fn.mock.calls.length, 0);

async function started(s: Setup, owner = OWNER) {
  const story = await createSession(owner, { leaderName: "Tim Cook" }, s.deps);
  await chooseTurningPoint(owner, story.id, { pointIndex: 0 }, s.deps);
  return story.id;
}

const decide = (s: Setup, id: string, turnIndex: number, decision = `plan ${turnIndex}`) =>
  submitDecision(OWNER, id, { turnIndex, decision }, s.deps);

async function code(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  return error instanceof ApiError ? error.code : error;
}

function seed(store: FakeStore, owner: string, count: number, createdAt: Date) {
  for (let i = 0; i < count; i++) {
    store.sessions.push({
      id: `00000000-0000-4000-8000-${String(1000 + store.sessions.length).padStart(12, "0")}`,
      ownerId: owner,
      leaderName: "L",
      leaderRole: "R",
      turningPoints: points,
      chosenPointIndex: null,
      status: "choosing",
      createdAt,
      updatedAt: createdAt,
    });
  }
}

describe("createSession", () => {
  it("stores a recognized leader in choosing and returns it", async () => {
    const s = setup();
    const story = await createSession(OWNER, { leaderName: "  tim cook " }, s.deps);
    expect(story).toMatchObject({
      status: "choosing",
      leader: { name: "Tim Cook", role: "CEO of Apple" },
      chosenPointIndex: null,
      turns: [],
    });
    expect(s.generators.suggestTurningPoints).toHaveBeenCalledWith("tim cook");
    expect(s.store.sessions).toHaveLength(1);
  });

  it("refuses an unknown leader and stores nothing", async () => {
    const s = setup();
    expect(await code(createSession(OWNER, { leaderName: "asdf qwerty" }, s.deps))).toBe(
      "unknown_leader",
    );
    expect(s.store.sessions).toHaveLength(0);
  });

  it("propagates LlmUnavailableError and stores nothing", async () => {
    const s = setup();
    s.generators.suggestTurningPoints.mockRejectedValueOnce(new LlmUnavailableError([]));
    await expect(createSession(OWNER, { leaderName: "Tim Cook" }, s.deps)).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
    expect(s.store.sessions).toHaveLength(0);
  });

  it("rate limits an owner with 10 stories in the last day, before any model call", async () => {
    const s = setup();
    seed(s.store, OWNER, 10, new Date(NOW.getTime() - 23 * HOUR));
    expect(await code(createSession(OWNER, { leaderName: "Tim Cook" }, s.deps))).toBe(
      "rate_limited",
    );
    expect(generatorCalls(s)).toBe(0);
  });

  it("ignores stories older than a day and other owners' stories", async () => {
    const s = setup();
    seed(s.store, OWNER, 10, new Date(NOW.getTime() - 25 * HOUR));
    seed(s.store, OTHER, 10, NOW);
    await expect(createSession(OWNER, { leaderName: "Tim Cook" }, s.deps)).resolves.toBeDefined();
  });

  it("validates the body first, even at the rate limit", async () => {
    const s = setup();
    seed(s.store, OWNER, 10, NOW);
    expect(await code(createSession(OWNER, { leaderName: "T" }, s.deps))).toBe("invalid_input");
    expect(await code(createSession(OWNER, undefined, s.deps))).toBe("invalid_input");
    expect(generatorCalls(s)).toBe(0);
  });
});

describe("listSessions", () => {
  it("returns the owner's 20 most recently updated stories, newest first", async () => {
    const s = setup();
    for (let i = 0; i < 25; i++) seed(s.store, OWNER, 1, new Date(NOW.getTime() - i * HOUR));
    seed(s.store, OTHER, 1, NOW);
    const list = await listSessions(OWNER, s.deps);
    expect(list).toHaveLength(20);
    const times = list.map((entry) => entry.updatedAt);
    expect(times).toEqual([...times].sort().reverse());
    expect(list[0].turningPoint).toBeNull();
  });

  it("puts a story whose decision was just submitted first", async () => {
    let clock = NOW;
    const s = setup(() => clock);
    const played = await started(s);
    clock = new Date(NOW.getTime() + HOUR);
    const other = await started(s);
    clock = new Date(NOW.getTime() + 2 * HOUR);
    const story = await decide(s, played, 0);
    expect(story.updatedAt).toBe(clock.toISOString());
    expect((await listSessions(OWNER, s.deps)).map((entry) => entry.id)).toEqual([played, other]);
  });

  it("returns [] for no owner without touching the store", async () => {
    const s = setup();
    const spy = vi.spyOn(s.store, "listByOwner");
    expect(await listSessions(null, s.deps)).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("unreachable stories", () => {
  it.each([
    ["another owner's id", OTHER, undefined],
    ["a null owner", null, undefined],
    ["a malformed id", OWNER, "123"],
  ])("%s is not_found for every action, whatever the body", async (_, owner, badId) => {
    const s = setup();
    const id = badId ?? (await started(s));
    const before = generatorCalls(s);
    const writes = s.store.writes;
    for (const body of [undefined, {}, { pointIndex: 0, turnIndex: 0, decision: "x" }]) {
      expect(await code(getSession(owner, id, s.deps))).toBe("not_found");
      expect(await code(chooseTurningPoint(owner, id, body, s.deps))).toBe("not_found");
      expect(await code(submitDecision(owner, id, body, s.deps))).toBe("not_found");
    }
    expect(generatorCalls(s)).toBe(before);
    expect(s.store.writes).toBe(writes);
  });

  it("rejects a malformed id before querying the store", async () => {
    const s = setup();
    const spy = vi.spyOn(s.store, "findForOwner");
    expect(await code(getSession(OWNER, "123", s.deps))).toBe("not_found");
    expect(await code(chooseTurningPoint(OWNER, "123", {}, s.deps))).toBe("not_found");
    expect(await code(submitDecision(OWNER, "123", {}, s.deps))).toBe("not_found");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("chooseTurningPoint", () => {
  it("stores turn 0, advances updatedAt and returns active", async () => {
    let clock = NOW;
    const s = setup(() => clock);
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    clock = new Date(NOW.getTime() + HOUR);
    const story = await chooseTurningPoint(OWNER, id, { pointIndex: 1 }, s.deps);
    expect(story).toMatchObject({ status: "active", chosenPointIndex: 1 });
    expect(story.turns).toEqual([{ index: 0, narrative: "opening", decision: null }]);
    expect(story.updatedAt).toBe(clock.toISOString());
    expect(s.generators.writeOpening).toHaveBeenCalledWith(
      expect.objectContaining({ turningPoint: points[1] }),
    );
  });

  it("returns the story for a repeated choice without a model call", async () => {
    const s = setup();
    const id = await started(s);
    const story = await chooseTurningPoint(OWNER, id, { pointIndex: 0 }, s.deps);
    expect(story.turns).toHaveLength(1);
    expect(s.generators.writeOpening).toHaveBeenCalledTimes(1);
  });

  it("conflicts on a different choice and refuses an out-of-range index", async () => {
    const s = setup();
    const id = await started(s);
    expect(await code(chooseTurningPoint(OWNER, id, { pointIndex: 1 }, s.deps))).toBe("conflict");
    expect(await code(chooseTurningPoint(OWNER, id, { pointIndex: 5 }, s.deps))).toBe(
      "invalid_input",
    );
    expect(await code(chooseTurningPoint(OWNER, id, { pointIndex: 2 }, s.deps))).toBe(
      "invalid_input",
    );
  });

  it("leaves the story unchanged when the narrator is unavailable", async () => {
    const s = setup();
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    s.generators.writeOpening.mockRejectedValueOnce(new LlmUnavailableError([]));
    await expect(chooseTurningPoint(OWNER, id, { pointIndex: 0 }, s.deps)).rejects.toBeInstanceOf(
      LlmUnavailableError,
    );
    expect((await getSession(OWNER, id, s.deps)).status).toBe("choosing");
  });

  it("surfaces a failing write as a non-ApiError and stores nothing", async () => {
    const s = setup();
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    s.store.failNextWrite();
    const error = await chooseTurningPoint(OWNER, id, { pointIndex: 0 }, s.deps).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
    const story = await getSession(OWNER, id, s.deps);
    expect(story.status).toBe("choosing");
    expect(story.turns).toEqual([]);
  });

  it("returns the winner's story on a lost race for the same index", async () => {
    const s = setup();
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    s.store.beforeNextWrite(() => void s.store.startStory(id, 0, { narrative: "winner", model: "m" }, NOW));
    const story = await chooseTurningPoint(OWNER, id, { pointIndex: 0 }, s.deps);
    expect(story.turns).toEqual([{ index: 0, narrative: "winner", decision: null }]);
  });

  it("conflicts on a lost race for a different index", async () => {
    const s = setup();
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    s.store.beforeNextWrite(() => void s.store.startStory(id, 1, { narrative: "winner", model: "m" }, NOW));
    expect(await code(chooseTurningPoint(OWNER, id, { pointIndex: 0 }, s.deps))).toBe("conflict");
  });
});

describe("getSession", () => {
  it("returns turns in order with recorded decisions", async () => {
    const s = setup();
    const id = await started(s);
    await decide(s, id, 0);
    const story = await getSession(OWNER, id, s.deps);
    expect(story.turns).toEqual([
      { index: 0, narrative: "opening", decision: "plan 0" },
      { index: 1, narrative: "turn 1", decision: null },
    ]);
  });
});

describe("submitDecision", () => {
  it("stores the trimmed decision and sends all turns to the generator", async () => {
    const s = setup();
    const id = await started(s);
    await submitDecision(OWNER, id, { turnIndex: 0, decision: "  cut it  " }, s.deps);
    expect(s.generators.writeContinuation).toHaveBeenCalledWith(
      expect.objectContaining({ turns: [{ narrative: "opening", decision: "cut it" }] }),
    );
    expect((await getSession(OWNER, id, s.deps)).turns[0].decision).toBe("cut it");
  });

  it("writes a later turn from the chosen point and every earlier decision", async () => {
    const s = setup();
    const { id } = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    await chooseTurningPoint(OWNER, id, { pointIndex: 1 }, s.deps);
    await decide(s, id, 0, "first");
    await decide(s, id, 1, "second");
    expect(s.generators.writeContinuation).toHaveBeenLastCalledWith(
      expect.objectContaining({
        turningPoint: points[1],
        turns: [
          { narrative: "opening", decision: "first" },
          { narrative: "turn 1", decision: "second" },
        ],
      }),
    );
  });

  it("finishes the story with the third decision", async () => {
    const s = setup();
    const id = await started(s);
    await decide(s, id, 0);
    await decide(s, id, 1);
    const story = await decide(s, id, 2);
    expect(story.status).toBe("finished");
    expect(story.turns).toHaveLength(4);
    expect(story.turns[3].decision).toBeNull();
  });

  it("returns the story for a repeated decision, also when finished", async () => {
    const s = setup();
    const id = await started(s);
    await decide(s, id, 0);
    await decide(s, id, 1);
    await decide(s, id, 2);
    const calls = s.generators.writeContinuation.mock.calls.length;
    const story = await decide(s, id, 2);
    expect(story.status).toBe("finished");
    expect(s.generators.writeContinuation).toHaveBeenCalledTimes(calls);
  });

  it("conflicts on a changed decision, before choosing and after the end", async () => {
    const s = setup();
    const fresh = await createSession(OWNER, { leaderName: "Tim Cook" }, s.deps);
    expect(await code(decide(s, fresh.id, 0))).toBe("conflict");

    const id = await started(s);
    await decide(s, id, 0);
    expect(await code(decide(s, id, 0, "something else"))).toBe("conflict");
    await decide(s, id, 1);
    await decide(s, id, 2);
    expect(await code(decide(s, id, 3))).toBe("conflict");
  });

  it("rejects a negative turn index without a model call", async () => {
    const s = setup();
    const id = await started(s);
    const calls = generatorCalls(s);
    expect(await code(decide(s, id, -1))).toBe("invalid_input");
    expect(generatorCalls(s)).toBe(calls);
  });

  it("can be retried after the narrator was unavailable", async () => {
    const s = setup();
    const id = await started(s);
    s.generators.writeContinuation.mockRejectedValueOnce(new LlmUnavailableError([]));
    await expect(decide(s, id, 0)).rejects.toBeInstanceOf(LlmUnavailableError);
    expect((await getSession(OWNER, id, s.deps)).turns).toEqual([
      { index: 0, narrative: "opening", decision: null },
    ]);
    expect((await decide(s, id, 0)).turns).toHaveLength(2);
  });

  it("can be retried after a failing write", async () => {
    const s = setup();
    const id = await started(s);
    s.store.failNextWrite();
    const error = await decide(s, id, 0).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
    expect((await getSession(OWNER, id, s.deps)).turns).toEqual([
      { index: 0, narrative: "opening", decision: null },
    ]);
    expect((await decide(s, id, 0)).turns).toHaveLength(2);
  });

  it("returns the winner's story on a lost race with the same decision", async () => {
    const s = setup();
    const id = await started(s);
    s.store.beforeNextWrite(
      () => void s.store.recordDecision(id, 0, "plan 0", { narrative: "winner", model: "m" }, false, NOW),
    );
    const story = await decide(s, id, 0);
    expect(story.turns.map((turn) => turn.narrative)).toEqual(["opening", "winner"]);
  });

  it("conflicts on a lost race with a different decision", async () => {
    const s = setup();
    const id = await started(s);
    s.store.beforeNextWrite(
      () => void s.store.recordDecision(id, 0, "other", { narrative: "winner", model: "m" }, false, NOW),
    );
    expect(await code(decide(s, id, 0))).toBe("conflict");
  });

  it("fails internally when a lost race has no winner, after one model call", async () => {
    const s = setup();
    const id = await started(s);
    s.store.loseNextWrite();
    const before = s.generators.writeContinuation.mock.calls.length;
    const error = await decide(s, id, 0).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(s.generators.writeContinuation).toHaveBeenCalledTimes(before + 1);
  });
});
