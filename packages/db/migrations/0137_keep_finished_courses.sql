-- Hand-written. Whoever finished a course keeps it when no rule and no learning path gives it to them
-- any more: their record and their certificate stand on it. Only an unfinished one is taken away.
-- Otherwise as in 0082, but for how the people of new enrolments are found. Postgres guesses how
-- many there are from how wide their rows are, and with more columns it took the plan that compares
-- every person with every other.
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
    SELECT s."id", s."removed_at" IS NOT NULL AS "is_removed",
      s."completed_at" IS NOT NULL AS "is_finished", w."user_id" IS NOT NULL AS "is_wanted"
    FROM (
      SELECT e."id", e."user_id", e."course_id", e."removed_at", e."completed_at" FROM "public"."enrolments" e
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
  ), "people" AS MATERIALIZED (
    -- Each person is looked up, not joined: a join is planned for the few rows that Postgres
    -- expects, and would compare every person with every other. Always in the same order.
    SELECT w."user_id", w."course_id"
    FROM (SELECT * FROM "wanted" ORDER BY "user_id", "course_id") w
    CROSS JOIN LATERAL (
      SELECT FROM "public"."users" u
      WHERE u."id" = w."user_id" AND u."status" <> 'deactivated' FOR KEY SHARE
    ) person
  ), "added" AS (
    -- The locks make a delete of the person or the course wait, instead of failing this on a key.
    INSERT INTO "public"."enrolments" ("organisation_id", "user_id", "course_id", "by_hand")
    SELECT $1, p."user_id", p."course_id", false
    FROM "people" p
    JOIN "public"."courses" c ON c."id" = p."course_id"
    ORDER BY p."user_id", p."course_id"
    FOR KEY SHARE OF c
    ON CONFLICT ("user_id", "course_id") DO NOTHING
    RETURNING 1
  ), "gone" AS (
    UPDATE "public"."enrolments" e SET "removed_at" = now(), "by_hand" = true
    WHERE e."id" = ANY (
        ARRAY(SELECT c."id" FROM "compared" c
          WHERE NOT c."is_removed" AND NOT c."is_wanted" AND NOT c."is_finished"))
      -- Asked again of the row itself: a course finished a moment ago is kept as well.
      -- Not IS NULL: that would let Postgres read an index of all who stand, and search the list
      -- of ids for each of them.
      AND num_nulls(e."removed_at", e."completed_at") = 2 AND NOT e."by_hand"
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM "added"), (SELECT count(*) FROM "back"), (SELECT count(*) FROM "gone")
  $q$ INTO "enrolled", "restored", "removed" USING "p_organisation", "p_users", "p_courses";
  RETURN NEXT;
END $function$;
