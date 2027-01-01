SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "session_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"time_zone" text NOT NULL,
	"place" text,
	"link" text,
	"places" integer,
	"leader" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"canceled_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_dates_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "session_dates_ends_later" CHECK ("session_dates"."ends_at" > "session_dates"."starts_at"),
	CONSTRAINT "session_dates_time_zone_length" CHECK (char_length("session_dates"."time_zone") between 1 and 128),
	CONSTRAINT "session_dates_is_somewhere" CHECK ("session_dates"."place" is not null or "session_dates"."link" is not null),
	CONSTRAINT "session_dates_place_length" CHECK (char_length("session_dates"."place") between 1 and 200),
	CONSTRAINT "session_dates_leader_length" CHECK (char_length("session_dates"."leader") between 1 and 200),
	CONSTRAINT "session_dates_link_https" CHECK ("session_dates"."link" ~ '^https://' and char_length("session_dates"."link") <= 2048),
	CONSTRAINT "session_dates_places_in_range" CHECK ("session_dates"."places" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "session_sign_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"date_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"state" text NOT NULL,
	"signed_up_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mark" text,
	"marked_at" timestamp with time zone,
	"marked_by" uuid,
	"lesson_done_at" timestamp with time zone,
	"course_done_at" timestamp with time zone,
	CONSTRAINT "session_sign_ups_date_attempt_unique" UNIQUE("date_id","attempt_id"),
	CONSTRAINT "session_sign_ups_state_known" CHECK ("session_sign_ups"."state" in ('going', 'waiting')),
	CONSTRAINT "session_sign_ups_mark_known" CHECK ("session_sign_ups"."mark" in ('present', 'absent', 'excused')),
	CONSTRAINT "session_sign_ups_mark_is_whole" CHECK (("session_sign_ups"."mark" is null) = ("session_sign_ups"."marked_at" is null)
        and ("session_sign_ups"."mark" is null or "session_sign_ups"."state" = 'going')
        and ("session_sign_ups"."mark" is not distinct from 'present'
          or ("session_sign_ups"."lesson_done_at" is null and "session_sign_ups"."course_done_at" is null)))
);
--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "session_dates" ADD CONSTRAINT "session_dates_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_dates" ADD CONSTRAINT "session_dates_item_organisation_fk" FOREIGN KEY ("item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_sign_ups" ADD CONSTRAINT "session_sign_ups_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_sign_ups" ADD CONSTRAINT "session_sign_ups_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_sign_ups" ADD CONSTRAINT "session_sign_ups_date_organisation_fk" FOREIGN KEY ("date_id","organisation_id") REFERENCES "public"."session_dates"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_sign_ups" ADD CONSTRAINT "session_sign_ups_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_dates_item" ON "session_dates" USING btree ("item_id","starts_at");--> statement-breakpoint
CREATE INDEX "session_dates_coming" ON "session_dates" USING btree ("starts_at") WHERE "session_dates"."canceled_at" is null;--> statement-breakpoint
CREATE INDEX "session_sign_ups_line" ON "session_sign_ups" USING btree ("date_id","state","signed_up_at","id");--> statement-breakpoint
CREATE INDEX "session_sign_ups_attempt" ON "session_sign_ups" USING btree ("attempt_id");--> statement-breakpoint
CREATE INDEX "session_sign_ups_marked_by" ON "session_sign_ups" USING btree ("marked_by") WHERE "session_sign_ups"."marked_by" is not null;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'session'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_rule_fits_kind" CHECK (("course_items"."kind" = 'link' and "course_items"."completion_rule" in ('on_open', 'on_confirm')
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'video' and "course_items"."completion_rule" = 'watched_share'
      and ("course_items"."content_url" is null or "course_items"."video_id" is null)
      and ("course_items"."content_url" is not null or "course_items"."video_id" is not null or "course_items"."removed_at" is not null) and "course_items"."completion_percent" is not null and "course_items"."completion_percent" between 1 and 100)
    or ("course_items"."kind" in ('coach', 'roleplay') and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is not null and "course_items"."content_url" !~ '[?#]'
      and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('scorm', 'cmi5') and "course_items"."completion_rule" = 'content_reports'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'lti' and "course_items"."completion_rule" = 'tool_reports'
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('page', 'file') and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'session' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
