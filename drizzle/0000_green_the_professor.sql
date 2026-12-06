CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"leader_name" text NOT NULL,
	"leader_role" text NOT NULL,
	"turning_points" jsonb NOT NULL,
	"chosen_point_index" smallint,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_chosen_point_index_check" CHECK ("sessions"."chosen_point_index" between 0 and 2),
	CONSTRAINT "sessions_status_check" CHECK ("sessions"."status" in ('choosing', 'active', 'finished'))
);
--> statement-breakpoint
CREATE TABLE "turns" (
	"session_id" uuid NOT NULL,
	"idx" smallint NOT NULL,
	"narrative" text NOT NULL,
	"decision" text,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turns_session_id_idx_pk" PRIMARY KEY("session_id","idx"),
	CONSTRAINT "turns_idx_check" CHECK ("turns"."idx" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "turns" ADD CONSTRAINT "turns_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_owner_updated_idx" ON "sessions" USING btree ("owner_id","updated_at" DESC NULLS LAST);