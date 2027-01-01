SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "company_policies" ADD COLUMN "stopped_at" timestamp with time zone;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
