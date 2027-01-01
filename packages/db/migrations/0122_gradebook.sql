SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "grades_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "grade_weight" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_grade_weight_in_range" CHECK ("course_items"."grade_weight" between 0 and 100);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
