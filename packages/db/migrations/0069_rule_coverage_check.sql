-- Hand-written: drizzle-kit does not generate functions.
-- "enrolment_rules_cover" (0045) as it was, but for its first question: whether the organisation has
-- any due date. Postgres answered it by reading who is covered by all rules of all organisations
-- once for each rule. Now it asks the rules first, and only when none has a due date whether one had.
-- That part takes the next rule in the index and compares it. Asked for the rule itself, Postgres
-- expects to meet a row early, and reads the whole table when there is none.
CREATE OR REPLACE FUNCTION "enrolment_rules_cover"("p_organisation" uuid, "p_users" uuid[], "p_courses" uuid[]) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  -- Someone who comes back within this time never left, as on a learning path.
  "short_absence" CONSTANT interval := '24 hours';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "public"."organisations" WHERE "id" = "p_organisation") THEN
    RETURN;
  END IF;
  PERFORM "public"."enrolment_rules_lock"("p_organisation");
  -- Most organisations have no due date at all: then there is nothing to keep.
  IF NOT EXISTS (
    SELECT 1 FROM "public"."enrolment_rules" r
    WHERE r."organisation_id" = "p_organisation"
      AND (r."due_at" IS NOT NULL OR r."due_days" IS NOT NULL)
  ) AND NOT EXISTS (
    SELECT 1 FROM "public"."enrolment_rules" r
    CROSS JOIN LATERAL (
      SELECT c."rule_id" FROM "public"."enrolment_rule_coverage" c WHERE c."rule_id" >= r."id"
      ORDER BY c."rule_id" LIMIT 1
    ) c
    WHERE r."organisation_id" = "p_organisation" AND c."rule_id" = r."id"
  ) THEN
    RETURN;
  END IF;
  IF "p_users" IS NULL OR cardinality("p_users") > 100 THEN
    DISCARD PLANS;
  END IF;

  EXECUTE $q$
  WITH "matched" AS MATERIALIZED (
    SELECT DISTINCT m."rule_id", m."user_id"
    FROM "public"."enrolment_rule_matches" m
    WHERE m."organisation_id" = $1 AND m."source" = 'rule'
      AND ($2 IS NULL OR m."user_id" = ANY ($2))
      AND ($3 IS NULL OR m."course_id" = ANY ($3))
      AND m."rule_id" = ANY (ARRAY(
        SELECT r."id" FROM "public"."enrolment_rules" r
        WHERE r."organisation_id" = $1 AND (r."due_at" IS NOT NULL OR r."due_days" IS NOT NULL)))
  ), "changed" AS MATERIALIZED (
    SELECT coalesce(m."rule_id", c."rule_id") AS "rule_id", coalesce(m."user_id", c."user_id") AS "user_id",
      m."user_id" IS NOT NULL AS "covers", c."since", c."ended_at"
    FROM "matched" m
    FULL JOIN (
      SELECT c."rule_id", c."user_id", c."since", c."ended_at"
      FROM "public"."enrolment_rule_coverage" c
      JOIN "public"."enrolment_rules" r ON r."id" = c."rule_id"
      WHERE r."organisation_id" = $1
        AND ($2 IS NULL OR c."user_id" = ANY ($2))
        AND ($3 IS NULL OR r."course_id" = ANY ($3))
    ) c ON c."rule_id" = m."rule_id" AND c."user_id" = m."user_id"
    WHERE (m."user_id" IS NOT NULL) <> (c."user_id" IS NOT NULL AND c."ended_at" IS NULL)
    ORDER BY 1, 2
  )
  INSERT INTO "public"."enrolment_rule_coverage" AS c
    ("rule_id", "user_id", "organisation_id", "since", "ended_at")
  SELECT ch."rule_id", ch."user_id", $1,
    CASE WHEN NOT ch."covers" OR ch."ended_at" > now() - $4 THEN ch."since" ELSE now() END,
    CASE WHEN ch."covers" THEN NULL ELSE now() END
  FROM "changed" ch
  CROSS JOIN LATERAL (SELECT FROM "public"."users" u WHERE u."id" = ch."user_id"
    AND (NOT ch."covers" OR u."status" <> 'deactivated') FOR KEY SHARE) u
  CROSS JOIN LATERAL (SELECT FROM "public"."enrolment_rules" r
    WHERE r."id" = ch."rule_id" FOR KEY SHARE) r
  ON CONFLICT ("rule_id", "user_id")
    DO UPDATE SET "since" = excluded."since", "ended_at" = excluded."ended_at"
  $q$ USING "p_organisation", "p_users", "p_courses", "short_absence";
END $$;
