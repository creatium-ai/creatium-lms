SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD COLUMN "lesson_order" json;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
