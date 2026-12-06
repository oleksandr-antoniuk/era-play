import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { sessions, turns, type SessionRow, type TurnRow } from "@/server/db/schema";
import type { Leader, TurningPoint } from "@/server/story/rules";

export type NewSession = { ownerId: string; leader: Leader; turningPoints: TurningPoint[] };
export type NewTurn = { narrative: string; model: string };
export type StoredStory = { session: SessionRow; turns: TurnRow[] };
export type WriteResult = "stored" | "lost_race";

/** Writes are all-or-nothing; `lost_race` means the turn they add already exists. */
export type SessionStore = {
  countCreatedSince(ownerId: string, since: Date): Promise<number>;
  insertSession(input: NewSession, now: Date): Promise<SessionRow>;
  listByOwner(ownerId: string, limit: number): Promise<SessionRow[]>;
  findForOwner(ownerId: string, id: string): Promise<StoredStory | null>;
  startStory(sessionId: string, pointIndex: number, opening: NewTurn, now: Date): Promise<WriteResult>;
  recordDecision(
    sessionId: string,
    turnIndex: number,
    decision: string,
    next: NewTurn,
    finishes: boolean,
    now: Date,
  ): Promise<WriteResult>;
};

const UNIQUE_VIOLATION = "23505";
const MAX_CAUSE_DEPTH = 5;

/** Drizzle wraps driver errors in `cause`; batch errors arrive unwrapped. */
export function isUniqueViolation(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && typeof current === "object" && current; depth++) {
    if ((current as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Groups the rows of a session left-joined to its turns, ordered by turn index. */
export function toStoredStory(
  rows: { session: SessionRow; turn: TurnRow | null }[],
): StoredStory | null {
  if (rows.length === 0) return null;
  return {
    session: rows[0].session,
    turns: rows.flatMap(({ turn }) => (turn ? [turn] : [])),
  };
}

async function write(run: () => Promise<unknown>): Promise<WriteResult> {
  try {
    await run();
    return "stored";
  } catch (error) {
    if (isUniqueViolation(error)) return "lost_race";
    throw error;
  }
}

// Must match `sessions_owner_updated_idx` exactly, nulls included, or Postgres sorts instead of using the index.
export const newestFirst = sql`${sessions.updatedAt} desc nulls last`;

export const drizzleSessionStore: SessionStore = {
  async countCreatedSince(ownerId, since) {
    const [row] = await db()
      .select({ value: count() })
      .from(sessions)
      .where(and(eq(sessions.ownerId, ownerId), gt(sessions.createdAt, since)));
    return row?.value ?? 0;
  },

  async insertSession({ ownerId, leader, turningPoints }, now) {
    const [row] = await db()
      .insert(sessions)
      .values({
        ownerId,
        leaderName: leader.name,
        leaderRole: leader.role,
        turningPoints,
        status: "choosing",
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return row;
  },

  listByOwner(ownerId, limit) {
    return db()
      .select()
      .from(sessions)
      .where(eq(sessions.ownerId, ownerId))
      .orderBy(newestFirst)
      .limit(limit);
  },

  // One statement, so the session and its turns come from the same snapshot.
  async findForOwner(ownerId, id) {
    const rows = await db()
      .select({ session: sessions, turn: turns })
      .from(sessions)
      .leftJoin(turns, eq(turns.sessionId, sessions.id))
      .where(and(eq(sessions.id, id), eq(sessions.ownerId, ownerId)))
      .orderBy(turns.idx);
    return toStoredStory(rows);
  },

  startStory(sessionId, pointIndex, opening, now) {
    return write(() =>
      db().batch([
        db()
          .update(sessions)
          .set({ status: "active", chosenPointIndex: pointIndex, updatedAt: now })
          .where(and(eq(sessions.id, sessionId), eq(sessions.status, "choosing"))),
        db().insert(turns).values({ sessionId, idx: 0, ...opening, createdAt: now }),
      ]),
    );
  },

  recordDecision(sessionId, turnIndex, decision, next, finishes, now) {
    return write(() =>
      db().batch([
        db()
          .update(turns)
          .set({ decision })
          .where(
            and(eq(turns.sessionId, sessionId), eq(turns.idx, turnIndex), isNull(turns.decision)),
          ),
        db()
          .insert(turns)
          .values({ sessionId, idx: turnIndex + 1, ...next, createdAt: now }),
        db()
          .update(sessions)
          .set(finishes ? { status: "finished", updatedAt: now } : { updatedAt: now })
          .where(eq(sessions.id, sessionId)),
      ]),
    );
  },
};
