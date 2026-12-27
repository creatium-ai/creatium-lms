-- Reads of pages queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lesson_pages" ADD COLUMN "course_gone_at" timestamp with time zone;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
