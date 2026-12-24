DROP INDEX "users_external_id";--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "created_by_subject" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "linked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "organisations_created_by_subject" ON "organisations" USING btree ("created_by_subject");--> statement-breakpoint
CREATE UNIQUE INDEX "users_external_id_org" ON "users" USING btree ("external_id","organisation_id");