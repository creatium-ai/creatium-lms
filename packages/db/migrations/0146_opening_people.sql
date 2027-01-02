SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "opens_for" jsonb;--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "opens_for" jsonb;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_opens_for_lists" CHECK ("course_items"."opens_for" is null or coalesce(jsonb_typeof("course_items"."opens_for"->'conditions') = 'array', false));--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_opens_for_lists" CHECK ("course_modules"."opens_for" is null or coalesce(jsonb_typeof("course_modules"."opens_for"->'conditions') = 'array', false));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
