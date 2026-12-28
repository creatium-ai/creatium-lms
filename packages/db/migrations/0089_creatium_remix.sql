SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "creatium_courses" ADD COLUMN "from_lesson_id" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
