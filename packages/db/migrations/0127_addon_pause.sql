SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lti_addons" ADD COLUMN "hosts" text[];--> statement-breakpoint
ALTER TABLE "lti_addons" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
UPDATE "lti_addons" a SET "hosts" = ARRAY(
	SELECT a."domain"
	UNION
	SELECT lower(substring(address from '^https?://([^/:?#\\]+)')) FROM (
		SELECT unnest(ARRAY[t."login_url", t."target_link_uri", t."deep_link_url", t."jwks_url"] || t."redirect_uris") AS address
		FROM "lti_tools" t WHERE t."id" = a."tool_id"
		UNION ALL
		SELECT w."url" FROM "webhooks" w WHERE w."tool_id" = a."tool_id"
	) named WHERE address ~ '^https?://[^/:?#\\]'
);--> statement-breakpoint
ALTER TABLE "lti_addons" ALTER COLUMN "hosts" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lti_addons" ADD CONSTRAINT "lti_addons_hosts_some" CHECK (cardinality("lti_addons"."hosts") between 1 and 50);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
