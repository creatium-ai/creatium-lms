SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "learner_layout" jsonb;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
