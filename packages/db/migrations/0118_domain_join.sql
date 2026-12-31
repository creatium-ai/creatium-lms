SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "domain_join_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "domain_join_codes_lower_case" CHECK ("domain_join_codes"."email" = lower("domain_join_codes"."email")),
	CONSTRAINT "domain_join_codes_tries_nonnegative" CHECK ("domain_join_codes"."tries" >= 0)
);
--> statement-breakpoint
CREATE TABLE "domain_join_domains" (
	"domain" text PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	CONSTRAINT "domain_join_domains_lower_case" CHECK ("domain_join_domains"."domain" = lower("domain_join_domains"."domain"))
);
--> statement-breakpoint
CREATE TABLE "domain_join_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "domain_join_version_nonnegative" CHECK ("domain_join_settings"."version" >= 0)
);
--> statement-breakpoint
ALTER TABLE "domain_join_codes" ADD CONSTRAINT "domain_join_codes_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_join_domains" ADD CONSTRAINT "domain_join_domains_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_join_settings" ADD CONSTRAINT "domain_join_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "domain_join_codes_company_email" ON "domain_join_codes" USING btree ("organisation_id","email");--> statement-breakpoint
CREATE INDEX "domain_join_codes_expiry" ON "domain_join_codes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "domain_join_domains_company" ON "domain_join_domains" USING btree ("organisation_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
