SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "optional" boolean DEFAULT false NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
