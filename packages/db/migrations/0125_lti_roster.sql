SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lti_tools" ADD COLUMN "roster" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "lti_tools" ADD CONSTRAINT "lti_tools_roster_known" CHECK ("lti_tools"."roster" in ('off', 'names', 'emails'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
