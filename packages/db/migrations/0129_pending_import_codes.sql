SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "pending_import_codes" (
	"organisation_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pending_import_codes_organisation_id_person_id_pk" PRIMARY KEY("organisation_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "pending_import_codes" ADD CONSTRAINT "pending_import_codes_person_organisation_fk" FOREIGN KEY ("person_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pending_import_codes_overdue" ON "pending_import_codes" USING btree ("organisation_id","created_at","person_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
