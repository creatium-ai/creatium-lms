SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "text_above" text;--> statement-breakpoint
ALTER TABLE "course_modules" ADD COLUMN "text_below" text;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_text_length" CHECK (char_length("course_items"."text_above") between 1 and 1000);--> statement-breakpoint
ALTER TABLE "course_modules" ADD CONSTRAINT "course_modules_text_length" CHECK (char_length("course_modules"."text_below") between 1 and 1000);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
