import { z } from "zod";
import { ApiError } from "@/server/http/errors";
import {
  suggestTurningPoints,
  writeContinuation,
  writeOpening,
} from "@/server/story/generate";
import {
  LIST_LIMIT,
  RATE_LIMIT_PER_DAY,
  chooseBodySchema,
  createBodySchema,
  decisionBodySchema,
  planChoice,
  planDecision,
  toStoryDto,
  toSummaryDto,
  type StoryDto,
  type SummaryDto,
} from "./rules";
import { drizzleSessionStore, type SessionStore, type StoredStory } from "./store";

export type SessionDeps = {
  store: SessionStore;
  generators: {
    suggestTurningPoints: typeof suggestTurningPoints;
    writeOpening: typeof writeOpening;
    writeContinuation: typeof writeContinuation;
  };
  now: () => Date;
};

const defaultDeps: SessionDeps = {
  store: drizzleSessionStore,
  generators: { suggestTurningPoints, writeOpening, writeContinuation },
  now: () => new Date(),
};

const DAY_MS = 24 * 60 * 60 * 1000;
const idSchema = z.uuid();

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiError("invalid_input");
  return result.data;
}

/** Every story action starts here: a story that is not the owner's does not exist. */
async function loadStory(
  store: SessionStore,
  ownerId: string | null,
  id: string,
): Promise<StoredStory> {
  if (ownerId === null || !idSchema.safeParse(id).success) throw new ApiError("not_found");
  const story = await store.findForOwner(ownerId, id);
  if (!story) throw new ApiError("not_found");
  return story;
}

const toDto = ({ session, turns }: StoredStory) => toStoryDto(session, turns);

/** A write lost to a concurrent request has been re-planned once; planning to generate again is a bug. */
function unresolvedRace(): never {
  throw new Error("lost race could not be resolved");
}

function unhandledPlan(plan: never): never {
  throw new Error(`unhandled plan: ${JSON.stringify(plan)}`);
}

export async function createSession(
  ownerId: string,
  body: unknown,
  deps: SessionDeps = defaultDeps,
): Promise<StoryDto> {
  const { leaderName } = parseBody(createBodySchema, body);
  const { store, generators, now } = deps;

  const recent = await store.countCreatedSince(ownerId, new Date(now().getTime() - DAY_MS));
  if (recent >= RATE_LIMIT_PER_DAY) throw new ApiError("rate_limited");

  const suggestion = await generators.suggestTurningPoints(leaderName);
  if (!suggestion.recognized) throw new ApiError("unknown_leader");

  const session = await store.insertSession(
    { ownerId, leader: suggestion.leader, turningPoints: suggestion.turningPoints },
    now(),
  );
  return toStoryDto(session, []);
}

export async function listSessions(
  ownerId: string | null,
  deps: SessionDeps = defaultDeps,
): Promise<SummaryDto[]> {
  if (ownerId === null) return [];
  const rows = await deps.store.listByOwner(ownerId, LIST_LIMIT);
  return rows.map(toSummaryDto);
}

export async function getSession(
  ownerId: string | null,
  id: string,
  deps: SessionDeps = defaultDeps,
): Promise<StoryDto> {
  return toDto(await loadStory(deps.store, ownerId, id));
}

export async function chooseTurningPoint(
  ownerId: string | null,
  id: string,
  body: unknown,
  deps: SessionDeps = defaultDeps,
): Promise<StoryDto> {
  const { store, generators, now } = deps;
  const story = await loadStory(store, ownerId, id);
  const { pointIndex } = parseBody(chooseBodySchema, body);

  const plan = planChoice(story.session, pointIndex);
  switch (plan.kind) {
    case "invalid":
      throw new ApiError("invalid_input");
    case "conflict":
      throw new ApiError("conflict");
    case "current":
      return toDto(story);
    case "generate":
      break;
    default:
      return unhandledPlan(plan);
  }

  const { session } = story;
  const opening = await generators.writeOpening({
    leader: { name: session.leaderName, role: session.leaderRole },
    turningPoint: session.turningPoints[pointIndex],
  });
  const result = await store.startStory(
    session.id,
    pointIndex,
    { narrative: opening.narrative, model: opening.generation.model },
    now(),
  );

  const stored = await loadStory(store, ownerId, id);
  if (result === "stored") return toDto(stored);
  const replan = planChoice(stored.session, pointIndex);
  switch (replan.kind) {
    case "current":
      return toDto(stored);
    case "generate":
      return unresolvedRace();
    case "invalid":
    case "conflict":
      throw new ApiError("conflict");
    default:
      return unhandledPlan(replan);
  }
}

export async function submitDecision(
  ownerId: string | null,
  id: string,
  body: unknown,
  deps: SessionDeps = defaultDeps,
): Promise<StoryDto> {
  const { store, generators, now } = deps;
  const story = await loadStory(store, ownerId, id);
  const { turnIndex, decision } = parseBody(decisionBodySchema, body);

  const plan = planDecision(story.session, story.turns, turnIndex, decision);
  if (plan.kind === "conflict") throw new ApiError("conflict");
  if (plan.kind === "current") return toDto(story);

  const { session, turns } = story;
  const next = await generators.writeContinuation({
    leader: { name: session.leaderName, role: session.leaderRole },
    turningPoint: session.turningPoints[session.chosenPointIndex ?? 0],
    turns: turns.map((turn) => ({
      narrative: turn.narrative,
      decision: turn.decision ?? decision,
    })),
  });
  const result = await store.recordDecision(
    session.id,
    turnIndex,
    decision,
    { narrative: next.narrative, model: next.generation.model },
    plan.finishes,
    now(),
  );

  const stored = await loadStory(store, ownerId, id);
  if (result === "stored") return toDto(stored);
  const replan = planDecision(stored.session, stored.turns, turnIndex, decision);
  switch (replan.kind) {
    case "current":
      return toDto(stored);
    case "generate":
      return unresolvedRace();
    case "conflict":
      throw new ApiError("conflict");
    default:
      return unhandledPlan(replan);
  }
}
