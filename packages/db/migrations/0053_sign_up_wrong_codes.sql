CREATE TABLE "company_sign_up_wrong_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email_hash" text NOT NULL,
	"typed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "company_sign_up_wrong_codes_email" ON "company_sign_up_wrong_codes" USING btree ("email_hash","typed_at");--> statement-breakpoint
CREATE INDEX "company_sign_up_wrong_codes_age" ON "company_sign_up_wrong_codes" USING btree ("typed_at");