SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "grade_pass_percent" integer;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "grade_categories" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "grade_levels" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "grade_category_id" uuid;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_grade_pass_percent_in_range" CHECK ("courses"."grade_pass_percent" between 1 and 100);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
