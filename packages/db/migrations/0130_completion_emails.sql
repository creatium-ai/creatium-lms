SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "due_reminder_settings" ADD COLUMN "completions_since" timestamp with time zone;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
