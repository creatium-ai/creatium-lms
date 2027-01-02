SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_requests" ADD COLUMN "told_manager_id" uuid;--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "requests_to_manager" boolean DEFAULT false NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
