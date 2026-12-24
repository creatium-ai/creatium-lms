CREATE TABLE "vouched_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject" text NOT NULL,
	"alias" text NOT NULL,
	"organisation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sign_in_services" ADD COLUMN "accounts_kept_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vouched_accounts" ADD CONSTRAINT "vouched_accounts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vouched_accounts_once" ON "vouched_accounts" USING btree ("subject","alias","organisation_id");