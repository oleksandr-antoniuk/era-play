import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { modelLabel } from "@/server/llm/model-spec";
import { configuredModelSpecs } from "@/server/llm/models";

type CheckStatus = "ok" | "not_configured" | "error";

async function checkDb(): Promise<CheckStatus> {
  if (!serverEnv().DATABASE_URL) return "not_configured";
  try {
    await db().execute(sql`select 1`);
    return "ok";
  } catch (error) {
    console.error("health: db check failed", error);
    return "error";
  }
}

function checkLlm(): { status: CheckStatus; models: string[] } {
  if (!serverEnv().LLM_MODELS) return { status: "not_configured", models: [] };
  try {
    const models = configuredModelSpecs().map(modelLabel);
    return { status: "ok", models };
  } catch (error) {
    console.error("health: llm config invalid", error);
    return { status: "error", models: [] };
  }
}

export async function GET() {
  await connection();

  const database = await checkDb();
  const llm = checkLlm();
  const healthy = database !== "error" && llm.status !== "error";

  return Response.json(
    { status: healthy ? "ok" : "degraded", db: database, llm },
    { status: healthy ? 200 : 503 },
  );
}
