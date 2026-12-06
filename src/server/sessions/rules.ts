import { z } from "zod";
import type { SessionRow, TurnRow } from "@/server/db/schema";
import { DECISIONS_PER_STORY, decisionSchema, typedNameSchema } from "@/server/story/rules";

export const RATE_LIMIT_PER_DAY = 10;
export const LIST_LIMIT = 20;

export const createBodySchema = z.object({ leaderName: typedNameSchema });
export const chooseBodySchema = z.object({ pointIndex: z.number().int().min(0) });
export const decisionBodySchema = z.object({
  turnIndex: z.number().int().min(0),
  decision: decisionSchema,
});

export type SessionState = Pick<SessionRow, "status" | "chosenPointIndex" | "turningPoints">;
export type TurnState = Pick<TurnRow, "idx" | "decision">;

export type ChoicePlan =
  | { kind: "generate" }
  | { kind: "current" }
  | { kind: "invalid" }
  | { kind: "conflict" };

export type DecisionPlan =
  | { kind: "generate"; finishes: boolean }
  | { kind: "current" }
  | { kind: "conflict" };

/** The index range check comes first so an invalid index is refused in every status. */
export function planChoice(session: SessionState, pointIndex: number): ChoicePlan {
  if (pointIndex >= session.turningPoints.length) return { kind: "invalid" };
  if (session.status === "choosing") return { kind: "generate" };
  return session.chosenPointIndex === pointIndex ? { kind: "current" } : { kind: "conflict" };
}

/** `turns` are ordered by index and `decision` is already trimmed. */
export function planDecision(
  session: Pick<SessionState, "status">,
  turns: TurnState[],
  turnIndex: number,
  decision: string,
): DecisionPlan {
  if (session.status !== "active" && session.status !== "finished") return { kind: "conflict" };
  const turn = turns.find((candidate) => candidate.idx === turnIndex);
  if (!turn) return { kind: "conflict" };
  if (turn.decision !== null) {
    return turn.decision === decision ? { kind: "current" } : { kind: "conflict" };
  }
  if (session.status !== "active" || turnIndex !== turns.length - 1) return { kind: "conflict" };
  return { kind: "generate", finishes: turnIndex === DECISIONS_PER_STORY - 1 };
}

type StorySession = Pick<
  SessionRow,
  | "id"
  | "status"
  | "leaderName"
  | "leaderRole"
  | "turningPoints"
  | "chosenPointIndex"
  | "createdAt"
  | "updatedAt"
>;

export function toStoryDto(session: StorySession, turns: Pick<TurnRow, "idx" | "narrative" | "decision">[]) {
  return {
    id: session.id,
    status: session.status,
    leader: { name: session.leaderName, role: session.leaderRole },
    turningPoints: session.turningPoints,
    chosenPointIndex: session.chosenPointIndex,
    turns: [...turns]
      .sort((a, b) => a.idx - b.idx)
      .map((turn) => ({ index: turn.idx, narrative: turn.narrative, decision: turn.decision })),
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}

export function toSummaryDto(
  session: Pick<
    SessionRow,
    "id" | "status" | "leaderName" | "leaderRole" | "turningPoints" | "chosenPointIndex" | "updatedAt"
  >,
) {
  const point =
    session.chosenPointIndex === null ? undefined : session.turningPoints[session.chosenPointIndex];
  return {
    id: session.id,
    status: session.status,
    leader: { name: session.leaderName, role: session.leaderRole },
    turningPoint: point ? { title: point.title, year: point.year } : null,
    updatedAt: session.updatedAt.toISOString(),
  };
}

export type StoryDto = ReturnType<typeof toStoryDto>;
export type SummaryDto = ReturnType<typeof toSummaryDto>;
