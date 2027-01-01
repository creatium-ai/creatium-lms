SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "collection_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"approved_at" timestamp with time zone,
	"only_authors" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_entries_answers_are_a_list" CHECK (jsonb_typeof("collection_entries"."answers") = 'array')
);
--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "collection" text;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_entries_attempt" ON "collection_entries" USING btree ("attempt_id","created_at");--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_collection_fits_kind" CHECK (("course_items"."collection" is not null) = ("course_items"."kind" = 'collection'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_collection_is_a_form" CHECK (jsonb_typeof("course_items"."collection"::jsonb -> 'fields') = 'array');--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'session', 'questions', 'collection'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_rule_fits_kind" CHECK (("course_items"."kind" = 'link' and "course_items"."completion_rule" in ('on_open', 'on_confirm')
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'video' and "course_items"."completion_rule" = 'watched_share'
      and ("course_items"."content_url" is null or "course_items"."video_id" is null)
      and ("course_items"."content_url" is not null or "course_items"."video_id" is not null or "course_items"."removed_at" is not null) and "course_items"."completion_percent" is not null and "course_items"."completion_percent" between 1 and 100)
    or ("course_items"."kind" in ('coach', 'roleplay') and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is not null and "course_items"."content_url" !~ '[?#]'
      and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or (("course_items"."kind" in ('scorm', 'cmi5') and "course_items"."completion_rule" = 'content_reports'
        or "course_items"."kind" = 'scorm' and "course_items"."completion_rule" = 'on_open')
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'lti' and "course_items"."completion_rule" = 'tool_reports'
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('page', 'file') and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'session' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'questions' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'collection' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
