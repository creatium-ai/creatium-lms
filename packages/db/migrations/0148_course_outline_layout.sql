SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "outline_layout" text DEFAULT 'modules' NOT NULL;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_outline_layout_known" CHECK ("courses"."outline_layout" in ('modules', 'one_module', 'lessons'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
