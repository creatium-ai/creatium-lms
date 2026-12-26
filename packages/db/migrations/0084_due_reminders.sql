CREATE TABLE "due_reminder_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"days_before" integer[] NOT NULL,
	"days_after" integer[] NOT NULL,
	"looked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "due_reminder_settings_days_before" CHECK (cardinality("due_reminder_settings"."days_before") <= 3
    and array_position("due_reminder_settings"."days_before", null) is null
    and 1 <= all ("due_reminder_settings"."days_before") and 60 >= all ("due_reminder_settings"."days_before")
    and ("due_reminder_settings"."days_before"[1] > "due_reminder_settings"."days_before"[2]) is not false
    and ("due_reminder_settings"."days_before"[2] > "due_reminder_settings"."days_before"[3]) is not false),
	CONSTRAINT "due_reminder_settings_days_after" CHECK (cardinality("due_reminder_settings"."days_after") <= 3
    and array_position("due_reminder_settings"."days_after", null) is null
    and 1 <= all ("due_reminder_settings"."days_after") and 60 >= all ("due_reminder_settings"."days_after")
    and ("due_reminder_settings"."days_after"[1] < "due_reminder_settings"."days_after"[2]) is not false
    and ("due_reminder_settings"."days_after"[2] < "due_reminder_settings"."days_after"[3]) is not false),
	CONSTRAINT "due_reminder_settings_some_day" CHECK (cardinality("due_reminder_settings"."days_before") + cardinality("due_reminder_settings"."days_after") > 0)
);
--> statement-breakpoint
ALTER TABLE "due_reminder_settings" ADD CONSTRAINT "due_reminder_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;