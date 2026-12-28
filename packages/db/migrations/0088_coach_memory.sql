SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "ai_coaches" ADD COLUMN "remembers" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "launch_results" ADD COLUMN "coach_note" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "coach_memory_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
