SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_picture_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"for_new_courses" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "made_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid,
	"state" text DEFAULT 'making' NOT NULL,
	"problem" text,
	"preview" "bytea",
	"preview_owner" uuid,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	CONSTRAINT "made_pictures_preview" CHECK (("made_pictures"."preview" is null and "made_pictures"."preview_owner" is null)
      or ("made_pictures"."preview" is not null and "made_pictures"."preview_owner" is not null and "made_pictures"."state" = 'made'
      and octet_length("made_pictures"."preview") between 1 and 614400)),
	CONSTRAINT "made_pictures_state_known" CHECK ("made_pictures"."state" in ('making', 'made', 'failed')),
	CONSTRAINT "made_pictures_problem" CHECK (("made_pictures"."state" = 'failed') = ("made_pictures"."problem" is not null))
);
--> statement-breakpoint
ALTER TABLE "course_picture_settings" ADD CONSTRAINT "course_picture_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_pictures" ADD CONSTRAINT "made_pictures_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "made_pictures" ADD CONSTRAINT "made_pictures_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "made_pictures_org_asked" ON "made_pictures" USING btree ("organisation_id","asked_at");--> statement-breakpoint
CREATE INDEX "made_pictures_course_asked" ON "made_pictures" USING btree ("course_id","asked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "made_pictures_one_at_a_time" ON "made_pictures" USING btree ("course_id") WHERE "made_pictures"."state" = 'making';--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
