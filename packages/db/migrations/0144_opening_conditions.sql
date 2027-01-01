SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "opens_when" jsonb;--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "opens_when" jsonb;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_opens_when_lists" CHECK ("course_items"."opens_when" is null or coalesce(jsonb_typeof("course_items"."opens_when"->'conditions') = 'array', false));--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_opens_when_lists" CHECK ("course_modules"."opens_when" is null or coalesce(jsonb_typeof("course_modules"."opens_when"->'conditions') = 'array', false));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
