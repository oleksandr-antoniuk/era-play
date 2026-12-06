import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { serverEnv } from "@/server/env";
import * as schema from "./schema";

function createDb(url: string) {
  return drizzle({ client: neon(url), schema });
}

export type Db = ReturnType<typeof createDb>;

let cached: Db | undefined;

// The HTTP driver has no interactive transactions; use `db.batch([...])` for atomic multi-statement writes.
export function db(): Db {
  if (!cached) {
    const { DATABASE_URL } = serverEnv();
    if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");
    cached = createDb(DATABASE_URL);
  }
  return cached;
}
