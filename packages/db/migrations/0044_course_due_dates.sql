CREATE TABLE "enrolment_rule_coverage" (
	"rule_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "enrolment_rule_coverage_pk" PRIMARY KEY("rule_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD COLUMN "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD COLUMN "due_days" integer;--> statement-breakpoint
ALTER TABLE "enrolment_rule_coverage" ADD CONSTRAINT "enrolment_rule_coverage_rule_id_enrolment_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."enrolment_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment_rule_coverage" ADD CONSTRAINT "enrolment_rule_coverage_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrolment_rule_coverage" ADD CONSTRAINT "enrolment_rule_coverage_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolment_rule_coverage_user" ON "enrolment_rule_coverage" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_one_due_kind" CHECK ("enrolment_rules"."due_at" is null or "enrolment_rules"."due_days" is null);--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_due_days_range" CHECK ("enrolment_rules"."due_days" between 1 and 3650);--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate functions.
-- Since when the due date of each rule counts for each person, for the given people and courses
-- (NULL: all of them). The same statement as the coverage of "learning_paths_apply" (0033), which
-- says why it is written this way. A rule without a due date covers nobody here, so one that is
-- given a due date later starts everyone it covers on that day.
CREATE FUNCTION "enrolment_rules_cover"("p_organisation" uuid, "p_users" uuid[], "p_courses" uuid[]) RETURNS void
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
      AND (r."due_at" IS NOT NULL OR r."due_days" IS NOT NULL
        OR EXISTS (SELECT 1 FROM "public"."enrolment_rule_coverage" c WHERE c."rule_id" = r."id"))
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
END $$;--> statement-breakpoint
-- Every trigger calls "enrolment_rules_apply" by its name. What it did until now keeps its body
-- under a new name, and the old name does both.
ALTER FUNCTION "enrolment_rules_apply"(uuid, uuid[], uuid[]) RENAME TO "enrolment_rules_enrol";--> statement-breakpoint
CREATE FUNCTION "enrolment_rules_apply"("p_organisation" uuid, "p_users" uuid[], "p_courses" uuid[])
RETURNS TABLE ("enrolled" integer, "restored" integer, "removed" integer)
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "public"."enrolment_rules_cover"("p_organisation", "p_users", "p_courses");
  RETURN QUERY SELECT * FROM "public"."enrolment_rules_enrol"("p_organisation", "p_users", "p_courses");
END $$;
