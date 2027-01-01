SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "company_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"url" text,
	"doc" jsonb,
	"must_accept" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"accept_from" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_policies_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "company_policies_versions" CHECK ("company_policies"."accept_from" between 0 and "company_policies"."version"),
	CONSTRAINT "company_policies_title" CHECK (char_length("company_policies"."title") between 1 and 120),
	CONSTRAINT "company_policies_one_content" CHECK (num_nonnulls("company_policies"."body", "company_policies"."url", "company_policies"."doc") = 1),
	CONSTRAINT "company_policies_https" CHECK ("company_policies"."url" like 'https://%'),
	CONSTRAINT "company_policies_doc_size" CHECK (jsonb_typeof("company_policies"."doc") = 'object'
        and octet_length("company_policies"."doc"::text) <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "company_policy_acceptances" (
	"user_id" uuid NOT NULL,
	"policy_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"organisation_id" uuid NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_policy_acceptances_pk" PRIMARY KEY("user_id","policy_id","version")
);
--> statement-breakpoint
CREATE TABLE "company_policy_versions" (
	"policy_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"organisation_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"url" text,
	"doc" jsonb,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_policy_versions_pk" PRIMARY KEY("policy_id","version"),
	CONSTRAINT "company_policy_versions_company" UNIQUE("policy_id","version","organisation_id"),
	CONSTRAINT "company_policy_versions_from_one" CHECK ("company_policy_versions"."version" > 0),
	CONSTRAINT "company_policy_versions_title" CHECK (char_length("company_policy_versions"."title") between 1 and 120),
	CONSTRAINT "company_policy_versions_one_content" CHECK (num_nonnulls("company_policy_versions"."body", "company_policy_versions"."url", "company_policy_versions"."doc") = 1),
	CONSTRAINT "company_policy_versions_https" CHECK ("company_policy_versions"."url" like 'https://%'),
	CONSTRAINT "company_policy_versions_doc_size" CHECK (jsonb_typeof("company_policy_versions"."doc") = 'object'
        and octet_length("company_policy_versions"."doc"::text) <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "company_policies" ADD CONSTRAINT "company_policies_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_policy_acceptances" ADD CONSTRAINT "company_policy_acceptances_person" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_policy_acceptances" ADD CONSTRAINT "company_policy_acceptances_version" FOREIGN KEY ("policy_id","version","organisation_id") REFERENCES "public"."company_policy_versions"("policy_id","version","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_policy_versions" ADD CONSTRAINT "company_policy_versions_policy" FOREIGN KEY ("policy_id","organisation_id") REFERENCES "public"."company_policies"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_policies_list" ON "company_policies" USING btree ("organisation_id","created_at","id");--> statement-breakpoint
CREATE INDEX "company_policy_acceptances_of_policy" ON "company_policy_acceptances" USING btree ("policy_id","version");--> statement-breakpoint
CREATE INDEX "company_policy_acceptances_of_company" ON "company_policy_acceptances" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "company_policy_versions_of_company" ON "company_policy_versions" USING btree ("organisation_id");--> statement-breakpoint
-- Hand-written: drizzle-kit cannot express triggers. What people accepted, and when, is evidence.
CREATE FUNCTION "company_policy_versions_reject_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'company_policy_versions is append-only: publish a new version instead of changing one'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "company_policy_versions_append_only"
BEFORE UPDATE ON "company_policy_versions"
FOR EACH ROW EXECUTE FUNCTION "company_policy_versions_reject_update"();
--> statement-breakpoint
-- Hand-written: drizzle-kit cannot express triggers. What people accepted, and when, is evidence.
CREATE FUNCTION "company_policy_acceptances_reject_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'company_policy_acceptances is append-only: accept a version instead of changing one'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "company_policy_acceptances_append_only"
BEFORE UPDATE ON "company_policy_acceptances"
FOR EACH ROW EXECUTE FUNCTION "company_policy_acceptances_reject_update"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
