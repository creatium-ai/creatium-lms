SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "company_policies" DROP CONSTRAINT "company_policies_one_content";--> statement-breakpoint
ALTER TABLE "company_policy_versions" DROP CONSTRAINT "company_policy_versions_one_content";--> statement-breakpoint
ALTER TABLE "company_policies" ADD COLUMN "doc" jsonb;--> statement-breakpoint
ALTER TABLE "company_policy_versions" ADD COLUMN "doc" jsonb;--> statement-breakpoint
ALTER TABLE "company_policies" ADD CONSTRAINT "company_policies_doc_size" CHECK (jsonb_typeof("company_policies"."doc") = 'object'
        and octet_length("company_policies"."doc"::text) <= 1000000);--> statement-breakpoint
ALTER TABLE "company_policies" ADD CONSTRAINT "company_policies_one_content" CHECK (num_nonnulls("company_policies"."body", "company_policies"."url", "company_policies"."doc") = 1);--> statement-breakpoint
ALTER TABLE "company_policy_versions" ADD CONSTRAINT "company_policy_versions_doc_size" CHECK (jsonb_typeof("company_policy_versions"."doc") = 'object'
        and octet_length("company_policy_versions"."doc"::text) <= 1000000);--> statement-breakpoint
ALTER TABLE "company_policy_versions" ADD CONSTRAINT "company_policy_versions_one_content" CHECK (num_nonnulls("company_policy_versions"."body", "company_policy_versions"."url", "company_policy_versions"."doc") = 1);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
