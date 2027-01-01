-- Reads of a course queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "more_file_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
CREATE INDEX "course_items_more_files" ON "course_items" USING gin ("more_file_ids");--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_more_files_fit" CHECK (cardinality("course_items"."more_file_ids") = 0
      or ("course_items"."kind" = 'file' and cardinality("course_items"."more_file_ids") <= 19));--> statement-breakpoint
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
    or (("course_items"."kind" in ('page', 'file') and "course_items"."completion_rule" = 'on_confirm'
      or "course_items"."kind" = 'file' and "course_items"."completion_rule" = 'on_open')
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'session' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'questions' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'collection' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
