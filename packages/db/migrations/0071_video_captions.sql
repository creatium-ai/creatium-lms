CREATE TABLE "video_captions" (
	"video_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"language" text NOT NULL,
	"vtt" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_captions_pk" PRIMARY KEY("video_id","language"),
	CONSTRAINT "video_captions_language_code" CHECK ("video_captions"."language" ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
	CONSTRAINT "video_captions_size" CHECK (octet_length("video_captions"."vtt") between 1 and 2097152)
);
--> statement-breakpoint
ALTER TABLE "video_captions" ADD CONSTRAINT "video_captions_video_organisation_fk" FOREIGN KEY ("video_id","organisation_id") REFERENCES "public"."videos"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_captions_organisation" ON "video_captions" USING btree ("organisation_id");