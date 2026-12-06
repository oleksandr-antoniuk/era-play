import { z } from "zod";

export const TYPED_NAME_MIN = 2;
export const LEADER_NAME_MAX = 80;
export const LEADER_ROLE_MAX = 120;
export const TURNING_POINT_TITLE_MAX = 120;
export const TURNING_POINT_SUMMARY_MAX = 300;
export const TURNING_POINT_YEAR_MIN = 1700;
export const DECISION_MAX = 600;
export const NARRATIVE_MIN = 300;
export const NARRATIVE_MAX = 2_000;
export const DECISIONS_PER_STORY = 3;
export const TURNING_POINTS_MIN = 2;
export const TURNING_POINTS_MAX = 3;

/** Thrown before any model call when a generator input breaks a limit. */
export class StoryInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoryInputError";
  }
}

// Zod's min/max count code points; the limits here count UTF-16 code units (at most 3 UTF-8 bytes each).
// Postgres text cannot store U+0000.
const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((value) => value.length >= min && value.length <= max, {
      message: `must be ${min}-${max} characters`,
    })
    .refine((value) => !value.includes("\u0000"), { message: "must not contain NUL" });

const year = z.preprocess(
  (value) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value),
  z
    .number()
    .int()
    .min(TURNING_POINT_YEAR_MIN)
    .refine((value) => value <= new Date().getUTCFullYear()),
);

export const typedNameSchema = text(TYPED_NAME_MIN, LEADER_NAME_MAX);
export const decisionSchema = text(1, DECISION_MAX);
export const narrativeSchema = text(NARRATIVE_MIN, NARRATIVE_MAX);

export const leaderSchema = z.object({
  name: text(1, LEADER_NAME_MAX),
  role: text(1, LEADER_ROLE_MAX),
});

export const turningPointSchema = z.object({
  title: text(1, TURNING_POINT_TITLE_MAX),
  year,
  summary: text(1, TURNING_POINT_SUMMARY_MAX),
});

export const turnSchema = z.object({
  narrative: narrativeSchema,
  decision: decisionSchema,
});

export const turnsSchema = z.array(turnSchema).min(1).max(DECISIONS_PER_STORY);

export const openingInputSchema = z.object({
  leader: leaderSchema,
  turningPoint: turningPointSchema,
});

export const continuationInputSchema = openingInputSchema.extend({
  turns: turnsSchema,
});

export const turningPointsAnswerSchema = z.discriminatedUnion("recognized", [
  z.object({ recognized: z.literal(false) }),
  z.object({
    recognized: z.literal(true),
    name: leaderSchema.shape.name,
    role: leaderSchema.shape.role,
    turningPoints: z.array(turningPointSchema).min(TURNING_POINTS_MIN).max(TURNING_POINTS_MAX),
  }),
]);

export type Leader = z.infer<typeof leaderSchema>;
export type TurningPoint = z.infer<typeof turningPointSchema>;
export type Turn = z.infer<typeof turnSchema>;
export type TurningPointsAnswer = z.infer<typeof turningPointsAnswerSchema>;
export type OpeningInput = z.infer<typeof openingInputSchema>;
export type ContinuationInput = z.infer<typeof continuationInputSchema>;

export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new StoryInputError(
      result.error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; "),
    );
  }
  return result.data;
}
