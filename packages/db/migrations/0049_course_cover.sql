CREATE TABLE "course_pictures" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"version" uuid NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_pictures_content_type_known" CHECK ("course_pictures"."content_type" in ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "course_pictures_size" CHECK (octet_length("course_pictures"."bytes") between 1 and 614400)
);
--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "cover_photo" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "cover_version" uuid;--> statement-breakpoint
ALTER TABLE "course_pictures" ADD CONSTRAINT "course_pictures_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_pictures_organisation" ON "course_pictures" USING btree ("organisation_id");--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_cover_photo_name" CHECK ("courses"."cover_photo" ~ '^[a-z]+(-[a-z]+)*$');--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_one_picture" CHECK (num_nonnulls("courses"."thumbnail_url", "courses"."cover_photo", "courses"."cover_version") <= 1);