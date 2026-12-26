ALTER TABLE "library_items" DROP CONSTRAINT "library_items_kind_known";--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "lti_line_items" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "lti_tool_id" uuid;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "lti_tool_id" uuid;--> statement-breakpoint
ALTER TABLE "lti_launches" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "lti_line_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_lti_tool_fk" FOREIGN KEY ("lti_tool_id","organisation_id") REFERENCES "public"."lti_tools"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_lti_tool_fk" FOREIGN KEY ("lti_tool_id","organisation_id") REFERENCES "public"."lti_tools"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_launches" ADD CONSTRAINT "lti_launches_item_fk" FOREIGN KEY ("item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_line_items" ADD CONSTRAINT "lti_line_items_item_fk" FOREIGN KEY ("item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_items_lti_tool" ON "library_items" USING btree ("lti_tool_id") WHERE "library_items"."lti_tool_id" is not null;--> statement-breakpoint
CREATE INDEX "course_items_lti_tool" ON "course_items" USING btree ("lti_tool_id") WHERE "course_items"."lti_tool_id" is not null;--> statement-breakpoint
CREATE INDEX "lti_launches_item" ON "lti_launches" USING btree ("item_id") WHERE "lti_launches"."item_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "lti_line_items_tool_item" ON "lti_line_items" USING btree ("tool_id","item_id");--> statement-breakpoint
CREATE INDEX "lti_line_items_item" ON "lti_line_items" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_lti_tool_fits_kind" CHECK (("library_items"."lti_tool_id" is not null) = ("library_items"."kind" = 'lti'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_kind_known" CHECK ("library_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'page', 'lti'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_rule_fits_kind" CHECK (("library_items"."kind" = 'link' and "library_items"."completion_rule" in ('on_open', 'on_confirm')
      and "library_items"."content_url" is not null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'video' and "library_items"."completion_rule" = 'watched_share'
      and "library_items"."content_url" is not null and "library_items"."completion_percent" is not null and "library_items"."completion_percent" between 1 and 100)
    or ("library_items"."kind" in ('coach', 'roleplay') and "library_items"."completion_rule" = 'on_result'
      and "library_items"."content_url" is not null and "library_items"."content_url" !~ '[?#]'
      and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" in ('scorm', 'cmi5') and "library_items"."completion_rule" = 'content_reports'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'lti' and "library_items"."completion_rule" = 'tool_reports'
      and "library_items"."content_url" is not null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'page' and "library_items"."completion_rule" = 'on_confirm'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_lti_tool_fits_kind" CHECK (("course_items"."lti_tool_id" is not null) = ("course_items"."kind" = 'lti'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'lti'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_rule_fits_kind" CHECK (("course_items"."kind" = 'link' and "course_items"."completion_rule" in ('on_open', 'on_confirm')
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'video' and "course_items"."completion_rule" = 'watched_share'
      and "course_items"."content_url" is not null and "course_items"."completion_percent" is not null and "course_items"."completion_percent" between 1 and 100)
    or ("course_items"."kind" in ('coach', 'roleplay') and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is not null and "course_items"."content_url" !~ '[?#]'
      and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('scorm', 'cmi5') and "course_items"."completion_rule" = 'content_reports'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'lti' and "course_items"."completion_rule" = 'tool_reports'
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'page' and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "lti_line_items" ADD CONSTRAINT "lti_line_items_course_or_item" CHECK (num_nonnulls("lti_line_items"."course_id", "lti_line_items"."item_id") = 1);