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
    AND (e."removed_at" IS NULL OR e."completed_at" <= e."removed_at");--> statement-breakpoint
-- As it was, but for when somebody lost a course: that began before it had the lock of the rules, so
-- a course finished meanwhile was finished before it was lost.
CREATE OR REPLACE FUNCTION public.enrolment_rules_enrol(p_organisation uuid, p_users uuid[], p_courses uuid[])
 RETURNS TABLE(enrolled integer, restored integer, removed integer)
 LANGUAGE plpgsql
AS $function$
BEGIN
  "enrolled" := 0;
  "restored" := 0;
  "removed" := 0;
  -- Half way through deleting an organisation there is nothing left to keep true.
  IF NOT EXISTS (SELECT 1 FROM "public"."organisations" WHERE "id" = "p_organisation") THEN
    RETURN NEXT;
    RETURN;
  END IF;
  PERFORM "public"."enrolment_rules_lock"("p_organisation");
  IF "p_users" IS NULL OR cardinality("p_users") > 100 THEN
    DISCARD PLANS;
  END IF;

  -- The scope is written inside "wanted", where it reaches the indexes of each branch of the view.
  EXECUTE $q$
  WITH "wanted" AS MATERIALIZED (
    SELECT DISTINCT m."user_id", m."course_id"
    FROM "public"."enrolment_rule_matches" m
    WHERE m."organisation_id" = $1
      AND ($2 IS NULL OR m."user_id" = ANY ($2))
      AND ($3 IS NULL OR m."course_id" = ANY ($3))
  ), "compared" AS MATERIALIZED (
    -- Every enrolment a rule may bring back or take away, beside whether a rule wants it. A full
    -- join cannot be planned as a nested loop, which compares every person with every other when
    -- Postgres expects a few rows and there are thousands. Any condition on this join can turn it
    -- into a join that can be: they go where the rows are read, below.
    SELECT s."id", s."removed_at" IS NOT NULL AS "is_removed", w."user_id" IS NOT NULL AS "is_wanted"
    FROM (
      SELECT e."id", e."user_id", e."course_id", e."removed_at" FROM "public"."enrolments" e
      WHERE e."organisation_id" = $1 AND (e."removed_at" IS NOT NULL OR NOT e."by_hand")
        AND ($2 IS NULL OR e."user_id" = ANY ($2))
        AND ($3 IS NULL OR e."course_id" = ANY ($3))
    ) s
    FULL JOIN "wanted" w ON w."user_id" = s."user_id" AND w."course_id" = s."course_id"
  ), "back" AS (
    UPDATE "public"."enrolments" e SET "removed_at" = NULL, "by_hand" = false
    WHERE e."id" = ANY (ARRAY(SELECT c."id" FROM "compared" c WHERE c."is_removed" AND c."is_wanted"))
      -- Asked again of the row itself: someone may have changed it a moment ago.
      AND e."removed_at" IS NOT NULL
      -- Looked up for each row, not joined: a join could again compare every person with every other.
      AND (SELECT u."status" FROM "public"."users" u WHERE u."id" = e."user_id") <> 'deactivated'
    RETURNING 1
  ), "added" AS (
    -- The locks make a delete of the person or the course wait, instead of failing this on a key.
    INSERT INTO "public"."enrolments" ("organisation_id", "user_id", "course_id", "by_hand")
    SELECT $1, w."user_id", w."course_id", false
    FROM "wanted" w
    JOIN "public"."users" u ON u."id" = w."user_id" AND u."status" <> 'deactivated'
    JOIN "public"."courses" c ON c."id" = w."course_id"
    ORDER BY w."user_id", w."course_id"
    FOR KEY SHARE OF u, c
    ON CONFLICT ("user_id", "course_id") DO NOTHING
    RETURNING 1
  ), "gone" AS (
    UPDATE "public"."enrolments" e SET "removed_at" = greatest(now(), e."completed_at"), "by_hand" = true
    WHERE e."id" = ANY (
        ARRAY(SELECT c."id" FROM "compared" c WHERE NOT c."is_removed" AND NOT c."is_wanted"))
      -- Not IS NULL: that would let Postgres read an index of all who stand, and search the list
      -- of ids for each of them.
      AND num_nulls(e."removed_at") = 1 AND NOT e."by_hand"
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM "added"), (SELECT count(*) FROM "back"), (SELECT count(*) FROM "gone")
  $q$ INTO "enrolled", "restored", "removed" USING "p_organisation", "p_users", "p_courses";
  RETURN NEXT;
END $function$;
