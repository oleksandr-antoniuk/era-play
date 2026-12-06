import type { z } from "zod";
import { generateWithFallback, InvalidOutputError } from "@/server/llm/fallback";
import { modelChain, type ChainModel } from "@/server/llm/models";
import {
  buildContinuationPrompt,
  buildOpeningPrompt,
  buildTurningPointsPrompt,
} from "./prompts";
import {
  continuationInputSchema,
  narrativeSchema,
  openingInputSchema,
  parseInput,
  turningPointsAnswerSchema,
  typedNameSchema,
  type ContinuationInput,
  type Leader,
  type OpeningInput,
  type TurningPoint,
} from "./rules";

export type Generation = { model: string; inputTokens: number; outputTokens: number };

export type TurningPointsResult =
  | { recognized: false }
  | {
      recognized: true;
      leader: Leader;
      turningPoints: TurningPoint[];
      generation: Generation;
    };

export type NarrativeResult = { narrative: string; generation: Generation };

const TURNING_POINTS_MAX_OUTPUT = 600;
const NARRATIVE_MAX_OUTPUT = 700;

/** Accepts an answer only on a normal finish and when it passes `schema`. */
function parseAnswer<T>(schema: z.ZodType<T>) {
  return ({ value, finishReason }: { value: unknown; finishReason: string }): T => {
    if (finishReason !== "stop") throw new InvalidOutputError();
    const answer = schema.safeParse(value);
    if (!answer.success) throw new InvalidOutputError();
    return answer.data;
  };
}

function generation({ model, inputTokens, outputTokens }: Generation): Generation {
  return { model, inputTokens, outputTokens };
}

async function narrate(
  { system, prompt }: { system: string; prompt: string },
  chain: ChainModel[],
): Promise<NarrativeResult> {
  const result = await generateWithFallback({
    chain,
    system,
    prompt,
    maxOutputTokens: NARRATIVE_MAX_OUTPUT,
    temperature: 0.8,
    parse: parseAnswer(narrativeSchema),
  });
  return { narrative: result.value, generation: generation(result) };
}

/** Inputs are validated before the chain is built, so invalid input wins over a configuration error. */
export async function suggestTurningPoints(
  leaderName: string,
  chain?: ChainModel[],
): Promise<TurningPointsResult> {
  const typedName = parseInput(typedNameSchema, leaderName);
  const { system, prompt } = buildTurningPointsPrompt(typedName);
  const result = await generateWithFallback({
    chain: chain ?? modelChain(),
    system,
    prompt,
    json: true,
    maxOutputTokens: TURNING_POINTS_MAX_OUTPUT,
    temperature: 0.2,
    parse: parseAnswer(turningPointsAnswerSchema),
  });

  const answer = result.value;
  if (!answer.recognized) return { recognized: false };
  return {
    recognized: true,
    leader: { name: answer.name, role: answer.role },
    turningPoints: answer.turningPoints,
    generation: generation(result),
  };
}

export async function writeOpening(
  input: OpeningInput,
  chain?: ChainModel[],
): Promise<NarrativeResult> {
  const valid = parseInput(openingInputSchema, input);
  return narrate(buildOpeningPrompt(valid), chain ?? modelChain());
}

/** One or two turns give a continuation; the story's last turn gives the epilogue. */
export async function writeContinuation(
  input: ContinuationInput,
  chain?: ChainModel[],
): Promise<NarrativeResult> {
  const valid = parseInput(continuationInputSchema, input);
  return narrate(buildContinuationPrompt(valid), chain ?? modelChain());
}
