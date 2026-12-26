-- Reads of an enrolment queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
