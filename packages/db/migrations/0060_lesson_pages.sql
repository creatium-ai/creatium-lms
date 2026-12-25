CREATE TABLE "lesson_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"doc" jsonb NOT NULL,
	"picture_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_pages_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "lesson_pages_doc_size" CHECK (jsonb_typeof("lesson_pages"."doc") = 'object'
        and octet_length("lesson_pages"."doc"::text) <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "lesson_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_pictures_content_type_known" CHECK ("lesson_pictures"."content_type" in ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "lesson_pictures_size" CHECK (octet_length("lesson_pictures"."bytes") between 1 and 614400)
);
--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_kind_known";--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "library_items" ALTER COLUMN "content_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "page_id" uuid;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "page_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_pages" ADD CONSTRAINT "lesson_pages_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_pictures" ADD CONSTRAINT "lesson_pictures_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_pages_organisation" ON "lesson_pages" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "lesson_pictures_organisation" ON "lesson_pictures" USING btree ("organisation_id");--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_page_organisation_fk" FOREIGN KEY ("page_id","organisation_id") REFERENCES "public"."lesson_pages"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_page_organisation_fk" FOREIGN KEY ("page_id","organisation_id") REFERENCES "public"."lesson_pages"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_items_page" ON "library_items" USING btree ("page_id") WHERE "library_items"."page_id" is not null;--> statement-breakpoint
CREATE INDEX "course_items_page" ON "course_items" USING btree ("page_id") WHERE "course_items"."page_id" is not null;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_page_fits_kind" CHECK (("library_items"."page_id" is not null) = ("library_items"."kind" = 'page'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_kind_known" CHECK ("library_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'page'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_rule_fits_kind" CHECK (("library_items"."kind" = 'link' and "library_items"."completion_rule" in ('on_open', 'on_confirm')
      and "library_items"."content_url" is not null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'video' and "library_items"."completion_rule" = 'watched_share'
      and "library_items"."content_url" is not null and "library_items"."completion_percent" is not null and "library_items"."completion_percent" between 1 and 100)
    or ("library_items"."kind" in ('coach', 'roleplay') and "library_items"."completion_rule" = 'on_result'
      and "library_items"."content_url" is not null and "library_items"."content_url" !~ '[?#]'
      and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" in ('scorm', 'cmi5') and "library_items"."completion_rule" = 'content_reports'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null)
    or ("library_items"."kind" = 'page' and "library_items"."completion_rule" = 'on_confirm'
      and "library_items"."content_url" is null and "library_items"."duration_seconds" is null and "library_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_page_fits_kind" CHECK (("course_items"."page_id" is not null) = ("course_items"."kind" = 'page'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_rule_fits_kind" CHECK (("course_items"."kind" = 'link' and "course_items"."completion_rule" in ('on_open', 'on_confirm')
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'video' and "course_items"."completion_rule" = 'watched_share'
      and "course_items"."content_url" is not null and "course_items"."completion_percent" is not null and "course_items"."completion_percent" between 1 and 100)
    or ("course_items"."kind" in ('coach', 'roleplay') and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is not null and "course_items"."content_url" !~ '[?#]'
      and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('scorm', 'cmi5') and "course_items"."completion_rule" = 'content_reports'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'page' and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));