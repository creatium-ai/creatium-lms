CREATE TABLE "company_sign_ups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"organisation_id" uuid,
	"person_id" uuid,
	CONSTRAINT "company_sign_ups_email_unique" UNIQUE("email"),
	CONSTRAINT "company_sign_ups_email_lower_case" CHECK ("company_sign_ups"."email" = lower("company_sign_ups"."email")),
	CONSTRAINT "company_sign_ups_tries_nonnegative" CHECK ("company_sign_ups"."tries" >= 0),
	CONSTRAINT "company_sign_ups_created_together" CHECK (("company_sign_ups"."organisation_id" is null) = ("company_sign_ups"."person_id" is null))
);
--> statement-breakpoint
ALTER TABLE "company_sign_ups" ADD CONSTRAINT "company_sign_ups_person_organisation_fk" FOREIGN KEY ("person_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_sign_ups_expiry" ON "company_sign_ups" USING btree ("expires_at");