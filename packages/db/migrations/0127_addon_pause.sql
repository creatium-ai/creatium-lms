SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lti_addons" ADD COLUMN "hosts" text[];--> statement-breakpoint
ALTER TABLE "lti_addons" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
UPDATE "lti_addons" SET "hosts" = ARRAY["domain"];--> statement-breakpoint
ALTER TABLE "lti_addons" ALTER COLUMN "hosts" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lti_addons" ADD CONSTRAINT "lti_addons_hosts_some" CHECK (cardinality("lti_addons"."hosts") between 1 and 50);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
