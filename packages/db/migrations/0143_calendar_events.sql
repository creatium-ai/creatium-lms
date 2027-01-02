SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "calendar_event_audience" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"group_id" uuid,
	"org_unit_id" uuid,
	CONSTRAINT "calendar_event_audience_group" UNIQUE("event_id","group_id"),
	CONSTRAINT "calendar_event_audience_unit" UNIQUE("event_id","org_unit_id"),
	CONSTRAINT "calendar_event_audience_is_one" CHECK (num_nonnulls("calendar_event_audience"."group_id", "calendar_event_audience"."org_unit_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"title" text NOT NULL,
	"all_day" boolean DEFAULT false NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"place" text,
	"link" text,
	"note" text,
	"audience" text NOT NULL,
	"course_id" uuid,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_events_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "calendar_events_title" CHECK (char_length("calendar_events"."title") between 1 and 120),
	CONSTRAINT "calendar_events_place" CHECK (char_length("calendar_events"."place") between 1 and 200),
	CONSTRAINT "calendar_events_note" CHECK (char_length("calendar_events"."note") between 1 and 1000),
	CONSTRAINT "calendar_events_link" CHECK ("calendar_events"."link" ~ '^https://' and char_length("calendar_events"."link") <= 2048),
	CONSTRAINT "calendar_events_time_zone" CHECK (char_length("calendar_events"."time_zone") between 1 and 128),
	CONSTRAINT "calendar_events_ends_later" CHECK ("calendar_events"."ends_at" > "calendar_events"."starts_at"),
	CONSTRAINT "calendar_events_whole_days" CHECK (not "calendar_events"."all_day" or ("calendar_events"."starts_at" at time zone 'UTC' = date_trunc('day', "calendar_events"."starts_at" at time zone 'UTC') and "calendar_events"."ends_at" at time zone 'UTC' = date_trunc('day', "calendar_events"."ends_at" at time zone 'UTC'))),
	CONSTRAINT "calendar_events_audience" CHECK ("calendar_events"."audience" in ('everyone', 'chosen', 'course')),
	CONSTRAINT "calendar_events_course_has_one" CHECK (("calendar_events"."audience" = 'course') = ("calendar_events"."course_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "calendar_event_audience" ADD CONSTRAINT "calendar_event_audience_event_fk" FOREIGN KEY ("event_id","organisation_id") REFERENCES "public"."calendar_events"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_audience" ADD CONSTRAINT "calendar_event_audience_group_fk" FOREIGN KEY ("group_id","organisation_id") REFERENCES "public"."groups"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_audience" ADD CONSTRAINT "calendar_event_audience_unit_fk" FOREIGN KEY ("org_unit_id","organisation_id") REFERENCES "public"."org_units"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_course_company_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_event_audience_of_company" ON "calendar_event_audience" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "calendar_event_audience_by_group" ON "calendar_event_audience" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "calendar_event_audience_by_unit" ON "calendar_event_audience" USING btree ("org_unit_id");--> statement-breakpoint
CREATE INDEX "calendar_events_by_end" ON "calendar_events" USING btree ("organisation_id","ends_at","id");--> statement-breakpoint
CREATE INDEX "calendar_events_course" ON "calendar_events" USING btree ("course_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
