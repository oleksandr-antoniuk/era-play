import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { DECISIONS_PER_STORY, type TurningPoint } from "@/server/story/rules";

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id").notNull(),
    leaderName: text("leader_name").notNull(),
    leaderRole: text("leader_role").notNull(),
    turningPoints: jsonb("turning_points").$type<TurningPoint[]>().notNull(),
    chosenPointIndex: smallint("chosen_point_index"),
    status: text("status").$type<"choosing" | "active" | "finished">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("sessions_chosen_point_index_check", sql`${table.chosenPointIndex} between 0 and 2`),
    check("sessions_status_check", sql`${table.status} in ('choosing', 'active', 'finished')`),
    index("sessions_owner_updated_idx").on(table.ownerId, table.updatedAt.desc()),
  ],
);

export const turns = pgTable(
  "turns",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    idx: smallint("idx").notNull(),
    narrative: text("narrative").notNull(),
    decision: text("decision"),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.idx] }),
    check(
      "turns_idx_check",
      sql`${table.idx} between 0 and ${sql.raw(String(DECISIONS_PER_STORY))}`,
    ),
  ],
);

export type SessionRow = typeof sessions.$inferSelect;
export type TurnRow = typeof turns.$inferSelect;
