ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "module_id" uuid;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "item_id" uuid;--> statement-breakpoint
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
    or ("course_items"."kind" = 'page' and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));