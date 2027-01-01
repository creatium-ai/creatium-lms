-- Reads of a course queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- In the order of a save: the course, its items, and what it copies from the library.
LOCK TABLE "courses", "course_items", "library_items", "scorm_packages" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
ALTER TABLE "courses" DROP CONSTRAINT "courses_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "scorm_packages" DROP CONSTRAINT "scorm_packages_scorm_version_known";--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_rule_fits_kind" CHECK ("courses"."kind" is null
        or ("courses"."kind" = 'link' and "courses"."completion_rule" in ('on_open', 'on_confirm')
          and "courses"."content_url" is not null and "courses"."video_id" is null
          and "courses"."duration_seconds" is null and "courses"."completion_percent" is null)
        or ("courses"."kind" = 'video' and "courses"."completion_rule" = 'watched_share'
          and ("courses"."content_url" is null) <> ("courses"."video_id" is null)
          and "courses"."completion_percent" is not null and "courses"."completion_percent" between 1 and 100)
        or ("courses"."kind" in ('coach', 'roleplay') and "courses"."completion_rule" = 'on_result'
          and "courses"."content_url" is not null and "courses"."content_url" !~ '[?#]' and "courses"."video_id" is null
          and "courses"."duration_seconds" is null and "courses"."completion_percent" is null)
        or (("courses"."kind" in ('scorm', 'cmi5') and "courses"."completion_rule" = 'content_reports'
            or "courses"."kind" = 'scorm' and "courses"."completion_rule" = 'on_open')
          and "courses"."content_url" is null and "courses"."video_id" is null
          and "courses"."duration_seconds" is null and "courses"."completion_percent" is null)
        or ("courses"."kind" = 'lti' and "courses"."completion_rule" = 'tool_reports'
          and "courses"."content_url" is not null and "courses"."video_id" is null
          and "courses"."duration_seconds" is null and "courses"."completion_percent" is null));--> statement-breakpoint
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
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_rule_fits_kind" CHECK (("library_items"."kind" = 'link' and "library_items"."completion_rule" in ('on_open', 'on_confirm')
      and "library_items"."content_url" is not null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'video' and "library_items"."completion_rule" = 'watched_share'
      and "library_items"."content_url" is not null and "library_items"."completion_percent" is not null and "library_items"."completion_percent" between 1 and 100)
    or ("library_items"."kind" in ('coach', 'roleplay') and "library_items"."completion_rule" = 'on_result'
      and "library_items"."content_url" is not null and "library_items"."content_url" !~ '[?#]'
      and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or (("library_items"."kind" in ('scorm', 'cmi5') and "library_items"."completion_rule" = 'content_reports'
        or "library_items"."kind" = 'scorm' and "library_items"."completion_rule" = 'on_open')
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'lti' and "library_items"."completion_rule" = 'tool_reports'
      and "library_items"."content_url" is not null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" in ('page', 'file') and "library_items"."completion_rule" = 'on_confirm'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD CONSTRAINT "scorm_packages_scorm_version_known" CHECK ("scorm_packages"."scorm_version" in ('1.2', '2004', 'ims'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
