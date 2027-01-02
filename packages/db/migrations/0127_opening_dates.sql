SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "opens_after_days" integer;--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "opens_after_days" integer;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_opens_after_days_in_range" CHECK ("course_items"."opens_after_days" between 0 and 730);--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_opens_one_way" CHECK ("course_items"."opens_at" is null or "course_items"."opens_after_days" is null);--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_opens_after_days_in_range" CHECK ("course_modules"."opens_after_days" between 0 and 730);--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_opens_one_way" CHECK ("course_modules"."opens_at" is null or "course_modules"."opens_after_days" is null);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
