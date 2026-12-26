ALTER TABLE "enrolment_rules" DROP CONSTRAINT "enrolment_rules_one_per_target";--> statement-breakpoint
ALTER TABLE "enrolment_rules" DROP CONSTRAINT "enrolment_rules_kind_known";--> statement-breakpoint
ALTER TABLE "enrolment_rules" DROP CONSTRAINT "enrolment_rules_target_fits_kind";--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD COLUMN "after_course_id" uuid;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_after_course_organisation_fk" FOREIGN KEY ("after_course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolment_rules_after_course" ON "enrolment_rules" USING btree ("after_course_id") WHERE "enrolment_rules"."after_course_id" is not null;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_one_per_target" UNIQUE NULLS NOT DISTINCT("course_id","kind","group_id","org_unit_id","include_descendants","after_course_id");--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_not_after_itself" CHECK ("enrolment_rules"."after_course_id" <> "enrolment_rules"."course_id");--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_kind_known" CHECK ("enrolment_rules"."kind" in ('group', 'unit', 'organisation', 'course'));--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_target_fits_kind" CHECK (("enrolment_rules"."kind" = 'group') = ("enrolment_rules"."group_id" is not null)
      and ("enrolment_rules"."kind" = 'unit') = ("enrolment_rules"."org_unit_id" is not null)
      and ("enrolment_rules"."kind" = 'course') = ("enrolment_rules"."after_course_id" is not null));--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate views. The people of a course rule are added to those
-- of 0033: whoever finished the course that comes first. Losing that course afterwards changes
-- nothing. Someone who was finished by a change of its lessons after losing it did not finish it.
-- No trigger looks at "enrolments": finishing a course must not wait for the lock of the rules, so
-- the API applies the rules for that person once the completion is saved, and looks for any it missed.
CREATE OR REPLACE VIEW "enrolment_rule_matches" AS
  SELECT r."organisation_id", r."id" AS "rule_id", r."course_id", gm."user_id",
    'rule'::text AS "source"
  FROM "enrolment_rules" r
  JOIN "group_members" gm ON gm."group_id" = r."group_id"
  WHERE r."kind" = 'group'
  UNION ALL
  SELECT r."organisation_id", r."id", r."course_id", m."user_id", 'rule'
  FROM "enrolment_rules" r
  JOIN "org_unit_ancestors" a
    ON a."ancestor_id" = r."org_unit_id" AND (r."include_descendants" OR a."depth" = 0)
  JOIN "org_unit_members" m ON m."org_unit_id" = a."descendant_id"
  WHERE r."kind" = 'unit'
  UNION ALL
  SELECT r."organisation_id", r."id", r."course_id", u."id", 'rule'
  FROM "enrolment_rules" r
  JOIN "users" u ON u."organisation_id" = r."organisation_id"
  WHERE r."kind" = 'organisation'
  UNION ALL
  SELECT l."organisation_id", l."path_id", pc."course_id", l."user_id", 'path'
  FROM "learning_path_learners" l
  JOIN "learning_path_courses" pc ON pc."path_id" = l."path_id"
  WHERE l."removed_at" IS NULL
  UNION ALL
  SELECT r."organisation_id", r."id", r."course_id", e."user_id", 'rule'
  FROM "enrolment_rules" r
  JOIN "enrolments" e ON e."course_id" = r."after_course_id"
  WHERE r."kind" = 'course' AND e."completed_at" IS NOT NULL
    AND (e."removed_at" IS NULL OR e."completed_at" <= e."removed_at");
