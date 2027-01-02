SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "saved_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"unit_id" uuid,
	"group_id" uuid,
	"course_id" uuid,
	"fields" text[] NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_reports_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "saved_reports_name" CHECK (char_length("saved_reports"."name") between 1 and 120),
	CONSTRAINT "saved_reports_status" CHECK ("saved_reports"."status" in ('all', 'finished', 'late', 'not_finished', 'not_started')),
	CONSTRAINT "saved_reports_team_or_group" CHECK (num_nonnulls("saved_reports"."unit_id", "saved_reports"."group_id") <= 1),
	CONSTRAINT "saved_reports_fields" CHECK (cardinality("saved_reports"."fields") between 1 and 20)
);
--> statement-breakpoint
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_owner_organisation_fk" FOREIGN KEY ("owner_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_reports_owner" ON "saved_reports" USING btree ("owner_id","organisation_id");--> statement-breakpoint
CREATE INDEX "saved_reports_shared" ON "saved_reports" USING btree ("organisation_id") WHERE "saved_reports"."shared";--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
