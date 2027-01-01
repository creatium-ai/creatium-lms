SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "company_join_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "company_join_requests_lower_case" CHECK ("company_join_requests"."email" = lower("company_join_requests"."email")),
	CONSTRAINT "company_join_requests_tries" CHECK ("company_join_requests"."tries" >= 0)
);
--> statement-breakpoint
CREATE TABLE "company_registrations" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"needs_approval" boolean DEFAULT true NOT NULL,
	"domains" text[] DEFAULT '{}' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "company_registrations_domains" CHECK (cardinality("company_registrations"."domains") <= 20),
	CONSTRAINT "company_registrations_on_with_domain" CHECK (not "company_registrations"."enabled" or cardinality("company_registrations"."domains") > 0)
);
--> statement-breakpoint
ALTER TABLE "company_join_requests" ADD CONSTRAINT "company_join_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_registrations" ADD CONSTRAINT "company_registrations_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_join_requests_email" ON "company_join_requests" USING btree ("email");--> statement-breakpoint
CREATE INDEX "company_join_requests_expiry" ON "company_join_requests" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "company_join_requests_one_waiting" ON "company_join_requests" USING btree ("organisation_id","email") WHERE "company_join_requests"."confirmed_at" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
