CREATE TABLE "sign_in_services" (
	"alias" text PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "users_external_id";--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "created_by_subject" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sign_in_services" ADD CONSTRAINT "sign_in_services_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sign_in_services_organisation" ON "sign_in_services" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "organisations_created_by_subject" ON "organisations" USING btree ("created_by_subject");--> statement-breakpoint
CREATE UNIQUE INDEX "users_external_id_org" ON "users" USING btree ("external_id","organisation_id");