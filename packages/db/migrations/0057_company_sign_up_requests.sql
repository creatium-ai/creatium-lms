ALTER TABLE "company_sign_ups" DROP CONSTRAINT "company_sign_ups_email_unique";--> statement-breakpoint
CREATE INDEX "company_sign_ups_email" ON "company_sign_ups" USING btree ("email");