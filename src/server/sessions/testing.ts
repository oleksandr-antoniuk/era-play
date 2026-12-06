import type { SessionRow, TurnRow } from "@/server/db/schema";
import type { SessionStore, WriteResult } from "./store";

export type FakeStore = SessionStore & {
  sessions: SessionRow[];
  turns: TurnRow[];
  /** The next write returns `lost_race` and changes nothing. */
  loseNextWrite(): void;
  /** The next write throws and changes nothing. */
  failNextWrite(): void;
  /** Runs once at the start of the next write, standing in for a competing request. */
  beforeNextWrite(competing: () => void): void;
  writes: number;
};

export function fakeStore(): FakeStore {
  let nextId = 1;
  let pending: "lose" | "fail" | undefined;
  let competing: (() => void) | undefined;

  const store: FakeStore = {
    sessions: [],
    turns: [],
    writes: 0,
    loseNextWrite: () => void (pending = "lose"),
    failNextWrite: () => void (pending = "fail"),
    beforeNextWrite: (hook) => void (competing = hook),

    async countCreatedSince(ownerId, since) {
      return store.sessions.filter((s) => s.ownerId === ownerId && s.createdAt > since).length;
    },

    async insertSession({ ownerId, leader, turningPoints }, now) {
      const row: SessionRow = {
        id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
        ownerId,
        leaderName: leader.name,
        leaderRole: leader.role,
        turningPoints,
        chosenPointIndex: null,
        status: "choosing",
        createdAt: now,
        updatedAt: now,
      };
      store.sessions.push(row);
      return row;
    },

    async listByOwner(ownerId, limit) {
      return store.sessions
        .filter((s) => s.ownerId === ownerId)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, limit);
    },

    async findForOwner(ownerId, id) {
      const session = store.sessions.find((s) => s.id === id && s.ownerId === ownerId);
      if (!session) return null;
      const turns = store.turns.filter((t) => t.sessionId === id).sort((a, b) => a.idx - b.idx);
      return { session: { ...session }, turns: turns.map((t) => ({ ...t })) };
    },

    async startStory(sessionId, pointIndex, opening, now) {
      return atomic((): WriteResult => {
        const session = store.sessions.find((s) => s.id === sessionId);
        if (store.turns.some((t) => t.sessionId === sessionId && t.idx === 0)) return "lost_race";
        if (session?.status !== "choosing") return "lost_race";
        Object.assign(session, { status: "active", chosenPointIndex: pointIndex, updatedAt: now });
        store.turns.push({ sessionId, idx: 0, ...opening, decision: null, createdAt: now });
        return "stored";
      });
    },

    async recordDecision(sessionId, turnIndex, decision, next, finishes, now) {
      return atomic((): WriteResult => {
        const idx = turnIndex + 1;
        if (store.turns.some((t) => t.sessionId === sessionId && t.idx === idx)) return "lost_race";
        const session = store.sessions.find((s) => s.id === sessionId);
        const turn = store.turns.find((t) => t.sessionId === sessionId && t.idx === turnIndex);
        if (!session || !turn) return "lost_race";
        turn.decision = decision;
        store.turns.push({ sessionId, idx, ...next, decision: null, createdAt: now });
        session.updatedAt = now;
        if (finishes) session.status = "finished";
        return "stored";
      });
    },
  };

  function atomic(apply: () => WriteResult): WriteResult {
    store.writes++;
    const hook = competing;
    competing = undefined;
    hook?.();
    const mode = pending;
    pending = undefined;
    if (mode === "fail") throw new Error("database rejected the write");
    if (mode === "lose") return "lost_race";
    return apply();
  }

  return store;
}
