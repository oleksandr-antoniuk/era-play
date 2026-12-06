import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url().optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
  LLM_MODELS: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof envSchema>;

let cached: ServerEnv | undefined;

// Parsed on first use rather than at import, so `next build` works without secrets.
export function serverEnv(): ServerEnv {
  cached ??= envSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL || undefined,
    GROQ_API_KEY: process.env.GROQ_API_KEY || undefined,
    GOOGLE_GENERATIVE_AI_API_KEY:
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || undefined,
    LLM_MODELS: process.env.LLM_MODELS || undefined,
  });
  return cached;
}
