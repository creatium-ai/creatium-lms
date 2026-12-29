-- Reads of a course queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- The items of courses first, as a save of a course reads them before it copies from the library.
-- The other way round, each could wait for the other.
LOCK TABLE "course_items", "library_items" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
CREATE TABLE "lesson_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"state" text DEFAULT 'storing' NOT NULL,
	"file_name" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"content_type" text,
	"storage_key" text NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	"unused_since" timestamp with time zone,
	"course_gone_at" timestamp with time zone,
	CONSTRAINT "lesson_files_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "lesson_files_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "lesson_files_state_known" CHECK ("lesson_files"."state" in ('storing', 'ready', 'deleting')),
	CONSTRAINT "lesson_files_type_known" CHECK ("lesson_files"."content_type" in ('application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation')),
	CONSTRAINT "lesson_files_file_name_length" CHECK (char_length("lesson_files"."file_name") between 1 and 255),
	CONSTRAINT "lesson_files_storage_key_own" CHECK ("lesson_files"."storage_key" = 'lesson-files/' || "lesson_files"."organisation_id"::text || '/' || "lesson_files"."id"::text),
	CONSTRAINT "lesson_files_byte_size_positive" CHECK ("lesson_files"."byte_size" >= 1),
	CONSTRAINT "lesson_files_ready_is_known" CHECK ("lesson_files"."state" <> 'ready' or ("lesson_files"."content_type" is not null and "lesson_files"."ready_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_kind_known";--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "file_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_files" ADD CONSTRAINT "lesson_files_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_files" ADD CONSTRAINT "lesson_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_files_organisation" ON "lesson_files" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "lesson_files_state_created" ON "lesson_files" USING btree ("state","created_at");--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_file_organisation_fk" FOREIGN KEY ("file_id","organisation_id") REFERENCES "public"."lesson_files"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_file_organisation_fk" FOREIGN KEY ("file_id","organisation_id") REFERENCES "public"."lesson_files"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_items_file" ON "library_items" USING btree ("file_id") WHERE "library_items"."file_id" is not null;--> statement-breakpoint
CREATE INDEX "course_items_file" ON "course_items" USING btree ("file_id") WHERE "course_items"."file_id" is not null;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_file_fits_kind" CHECK (("library_items"."file_id" is not null) = ("library_items"."kind" = 'file'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_kind_known" CHECK ("library_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'page', 'file', 'lti'));--> statement-breakpoint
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
    or ("library_items"."kind" in ('page', 'file') and "library_items"."completion_rule" = 'on_confirm'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_file_fits_kind" CHECK (("course_items"."file_id" is null or "course_items"."kind" = 'file')
      and ("course_items"."file_id" is not null or "course_items"."kind" <> 'file' or "course_items"."removed_at" is not null));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti'));--> statement-breakpoint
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
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
