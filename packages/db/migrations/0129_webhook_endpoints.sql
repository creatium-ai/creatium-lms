SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "webhook_endpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"url" text NOT NULL,
	"events" text[] NOT NULL,
	"with_name_and_email" boolean DEFAULT false NOT NULL,
	"is_on" boolean DEFAULT true NOT NULL,
	"sealed_secret" text NOT NULL,
	"sealed_with" text NOT NULL,
	"old_sealed_secret" text,
	"old_sealed_with" text,
	"old_secret_until" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_endpoints_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "webhook_endpoints_url" CHECK ("webhook_endpoints"."url" ~ '^https?://[^[:space:]]+$'),
	CONSTRAINT "webhook_endpoints_no_login" CHECK ("webhook_endpoints"."url" !~ '^https?://[^/?#]*@'),
	CONSTRAINT "webhook_endpoints_events" CHECK (cardinality("webhook_endpoints"."events") > 0 and "webhook_endpoints"."events" <@ array['course.completed', 'course.assigned']::text[]),
	CONSTRAINT "webhook_endpoints_old_secret" CHECK (num_nonnulls("webhook_endpoints"."old_sealed_secret", "webhook_endpoints"."old_sealed_with", "webhook_endpoints"."old_secret_until") in (0, 3))
);
--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhook_endpoints_list" ON "webhook_endpoints" USING btree ("organisation_id","created_at","id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
