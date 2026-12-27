-- Reads of a course and of a video queue behind this change while it waits, so it gives up after
-- five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "module_id" uuid;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "replaces" text;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "video_id" uuid;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_video_organisation_fk" FOREIGN KEY ("video_id","organisation_id") REFERENCES "public"."videos"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_items_video" ON "course_items" USING btree ("video_id") WHERE "course_items"."video_id" is not null;--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_one_place" CHECK ("videos"."module_id" is null or "videos"."item_id" is null);--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_video_fits_kind" CHECK ("course_items"."video_id" is null or "course_items"."kind" = 'video');--> statement-breakpoint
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
    or ("course_items"."kind" = 'page' and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
-- Written by hand from here on: drizzle-kit does not generate functions or triggers.
-- An API server from before this looks only at "courses" when it sweeps, and would delete the file
-- of an item. The row is skipped, so its sweep neither fails nor is told to delete the file.
CREATE FUNCTION "videos_keep_of_items"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF EXISTS (SELECT 1 FROM "public"."course_items" WHERE "video_id" = OLD."id") THEN
		RETURN NULL;
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "videos_keep_of_items" BEFORE UPDATE OF "state" ON "videos" FOR EACH ROW WHEN (NEW."state" = 'deleting') EXECUTE FUNCTION "videos_keep_of_items"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
