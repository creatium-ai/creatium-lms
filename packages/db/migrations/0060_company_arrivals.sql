CREATE TABLE "company_arrivals" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"admin_id" uuid NOT NULL,
	"origin" text NOT NULL,
	"company" text NOT NULL,
	"sealed_key" text NOT NULL,
	"sealed_with" text NOT NULL,
	"step" text DEFAULT 'connected' NOT NULL,
	"arriving_id" uuid,
	"person_id" uuid,
	"place" jsonb,
	"counts" jsonb NOT NULL,
	"files" integer NOT NULL,
	"bytes" bigint NOT NULL,
	"copied_rows" integer DEFAULT 0 NOT NULL,
	"copied_files" integer DEFAULT 0 NOT NULL,
	"trouble" text,
	"trouble_file" text,
	"worker" uuid,
	"worker_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_arrivals_known_step" CHECK ("company_arrivals"."step" in ('connected', 'copying', 'finishing', 'opening', 'canceling')),
	CONSTRAINT "company_arrivals_worker_for_a_while" CHECK (("company_arrivals"."worker" is null) = ("company_arrivals"."worker_until" is null))
);
--> statement-breakpoint
ALTER TABLE "company_arrivals" ADD CONSTRAINT "company_arrivals_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_arrivals" ADD CONSTRAINT "company_arrivals_admin_organisation_fk" FOREIGN KEY ("admin_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;