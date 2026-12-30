SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "assessment_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_item_id" uuid,
	"library_item_id" uuid,
	"skill_id" uuid NOT NULL,
	CONSTRAINT "assessment_skills_course_skill" UNIQUE("course_item_id","skill_id"),
	CONSTRAINT "assessment_skills_library_skill" UNIQUE("library_item_id","skill_id"),
	CONSTRAINT "assessment_skills_one_item" CHECK (num_nonnulls("assessment_skills"."course_item_id", "assessment_skills"."library_item_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_activity_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_activity_fits_kind";--> statement-breakpoint
ALTER TABLE "learner_skill_levels" ADD COLUMN "scored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment_skills" ADD CONSTRAINT "assessment_skills_course_organisation_fk" FOREIGN KEY ("course_item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_skills" ADD CONSTRAINT "assessment_skills_library_organisation_fk" FOREIGN KEY ("library_item_id","organisation_id") REFERENCES "public"."library_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_skills" ADD CONSTRAINT "assessment_skills_skill_organisation_fk" FOREIGN KEY ("skill_id","organisation_id") REFERENCES "public"."skills"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_skills_skill" ON "assessment_skills" USING btree ("skill_id");--> statement-breakpoint
-- Both migrators run all pending files in one transaction, so validation would scan under exclusive locks.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_activity_fits_kind" CHECK ("library_items"."activity" is null or ("library_items"."kind" = 'lti' and "library_items"."activity" = 'assessment')
      or ("library_items"."kind" = 'link'
      and "library_items"."activity" in ('video', 'assessment', 'roleplay', 'coach', 'simulation'))) NOT VALID;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_activity_fits_kind" CHECK ("course_items"."activity" is null or ("course_items"."kind" = 'lti' and "course_items"."activity" = 'assessment')
      or ("course_items"."kind" = 'link'
      and "course_items"."activity" in ('video', 'assessment', 'roleplay', 'coach', 'simulation'))) NOT VALID;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
