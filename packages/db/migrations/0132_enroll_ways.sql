SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "category_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"category" text NOT NULL,
	"kind" text NOT NULL,
	"group_id" uuid,
	"org_unit_id" uuid,
	"include_descendants" boolean DEFAULT false NOT NULL,
	"due_at" timestamp with time zone,
	"due_days" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_rules_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "category_rules_category_length" CHECK (char_length("category_rules"."category") between 1 and 60),
	CONSTRAINT "category_rules_target_fits_kind" CHECK ("category_rules"."kind" in ('group', 'unit', 'organisation')
        and ("category_rules"."kind" = 'group') = ("category_rules"."group_id" is not null)
        and ("category_rules"."kind" = 'unit') = ("category_rules"."org_unit_id" is not null)
        and ("category_rules"."kind" = 'unit' or not "category_rules"."include_descendants")),
	CONSTRAINT "category_rules_one_due_kind" CHECK ("category_rules"."due_at" is null or "category_rules"."due_days" is null),
	CONSTRAINT "category_rules_due_days_range" CHECK ("category_rules"."due_days" between 1 and 3650)
);
--> statement-breakpoint
ALTER TABLE "enrolment_rules" DROP CONSTRAINT "enrolment_rules_one_per_target";--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD COLUMN "on_enrolled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD COLUMN "category_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_group_organisation_fk" FOREIGN KEY ("group_id","organisation_id") REFERENCES "public"."groups"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_unit_organisation_fk" FOREIGN KEY ("org_unit_id","organisation_id") REFERENCES "public"."org_units"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "category_rules_one_per_target" ON "category_rules" USING btree ("organisation_id",lower("category"),"kind",coalesce("group_id", "org_unit_id", "organisation_id"),"include_descendants");--> statement-breakpoint
CREATE INDEX "category_rules_group" ON "category_rules" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "category_rules_org_unit" ON "category_rules" USING btree ("org_unit_id");--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_category_rule_organisation_fk" FOREIGN KEY ("category_rule_id","organisation_id") REFERENCES "public"."category_rules"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolment_rules_category_rule" ON "enrolment_rules" USING btree ("category_rule_id") WHERE "enrolment_rules"."category_rule_id" is not null;--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_one_per_target" UNIQUE NULLS NOT DISTINCT("course_id","kind","group_id","org_unit_id","include_descendants","after_course_id","on_enrolled","category_rule_id");--> statement-breakpoint
ALTER TABLE "enrolment_rules" ADD CONSTRAINT "enrolment_rules_enrolled_only_in_course" CHECK ("enrolment_rules"."kind" = 'course' or not "enrolment_rules"."on_enrolled");--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate views. As in 0082, but a rule for a course has two
-- forms now: whoever finished that course, or whoever is enrolled in it.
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
  WHERE r."kind" = 'course' AND NOT r."on_enrolled" AND e."completed_at" IS NOT NULL
    AND (e."removed_at" IS NULL OR e."completed_at" <= e."removed_at")
  UNION ALL
  SELECT r."organisation_id", r."id", r."course_id", e."user_id", 'rule'
  FROM "enrolment_rules" r
  JOIN "enrolments" e ON e."course_id" = r."after_course_id"
  WHERE r."kind" = 'course' AND r."on_enrolled" AND e."removed_at" IS NULL;--> statement-breakpoint
-- Whoever gets or loses a course gets or loses those that follow being enrolled in it, in the same
-- transaction. Nothing waits for the lock of the rules unless such a rule is there, and finishing a
-- course never does. A rule that gives a course on and on in a circle is refused when it is saved,
-- and would end here anyway: an apply that changes nobody starts no other.
-- Whoever writes an enrolment takes that lock first, or else each could wait for the other.
CREATE FUNCTION "enrolment_rules_after_enrolments_added"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  "found" record;
BEGIN
  FOR "found" IN
    SELECT ch."organisation_id" AS "org", array_agg(DISTINCT ch."user_id") AS "users",
      array_agg(DISTINCT r."course_id") AS "courses"
    FROM "changed" ch
    JOIN "public"."enrolment_rules" r
      ON r."after_course_id" = ch."course_id" AND r."kind" = 'course' AND r."on_enrolled"
    GROUP BY 1 ORDER BY 1
  LOOP
    PERFORM "public"."enrolment_rules_apply"("found"."org", "found"."users", "found"."courses");
  END LOOP;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE FUNCTION "enrolment_rules_after_enrolments_changed"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  "found" record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "new_rows" n
    JOIN "public"."enrolment_rules" r
      ON r."after_course_id" = n."course_id" AND r."kind" = 'course' AND r."on_enrolled"
  ) THEN
    RETURN NULL;
  END IF;
  -- Planned each time: a plan made for one person compares every row with every other for thousands.
  FOR "found" IN EXECUTE $q$
    SELECT n."organisation_id" AS "org", array_agg(DISTINCT n."user_id") AS "users",
      array_agg(DISTINCT r."course_id") AS "courses"
    FROM "new_rows" n
    JOIN "old_rows" o ON o."id" = n."id"
    JOIN "public"."enrolment_rules" r
      ON r."after_course_id" = n."course_id" AND r."kind" = 'course' AND r."on_enrolled"
    WHERE (o."removed_at" IS NULL) <> (n."removed_at" IS NULL)
    GROUP BY 1 ORDER BY 1
  $q$ LOOP
    PERFORM "public"."enrolment_rules_apply"("found"."org", "found"."users", "found"."courses");
  END LOOP;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER "enrolments_apply_rules_added" AFTER INSERT ON "enrolments"
REFERENCING NEW TABLE AS "changed"
FOR EACH STATEMENT EXECUTE FUNCTION "enrolment_rules_after_enrolments_added"();--> statement-breakpoint
CREATE TRIGGER "enrolments_apply_rules_changed" AFTER UPDATE ON "enrolments"
REFERENCING OLD TABLE AS "old_rows" NEW TABLE AS "new_rows"
FOR EACH STATEMENT EXECUTE FUNCTION "enrolment_rules_after_enrolments_changed"();--> statement-breakpoint
-- Gives each published course of a category the rules of that category, and takes them from a course
-- that is in another one now. A course that is a draft again keeps what it has, as with any rule,
-- and one that moves while it is a draft gets the rules of its new category for those it loses.
-- NULL stands for all courses. What is missing comes first: who is covered before and after a move
-- never loses the course in between.
CREATE FUNCTION "enrolment_rules_by_category"("p_organisation" uuid, "p_courses" uuid[]) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "public"."enrolment_rules_lock"("p_organisation");
  INSERT INTO "public"."enrolment_rules" ("organisation_id", "course_id", "kind", "group_id",
    "org_unit_id", "include_descendants", "due_at", "due_days", "category_rule_id")
  SELECT k."organisation_id", c."id", k."kind", k."group_id", k."org_unit_id",
    k."include_descendants", k."due_at", k."due_days", k."id"
  FROM "public"."category_rules" k
  JOIN "public"."courses" c ON c."organisation_id" = k."organisation_id"
    AND lower(c."category") = lower(k."category")
  WHERE k."organisation_id" = "p_organisation" AND c."deleted_at" IS NULL
    AND (c."published" OR EXISTS (SELECT 1 FROM "public"."enrolment_rules" r
      JOIN "public"."category_rules" "old" ON "old"."id" = r."category_rule_id"
      WHERE r."course_id" = c."id" AND lower("old"."category") <> lower(c."category")))
    AND ("p_courses" IS NULL OR c."id" = ANY ("p_courses"))
    AND NOT EXISTS (SELECT 1 FROM "public"."enrolment_rules" r
      WHERE r."category_rule_id" = k."id" AND r."course_id" = c."id")
  ORDER BY c."id", k."id"
  ON CONFLICT DO NOTHING;
  DELETE FROM "public"."enrolment_rules" r
  USING "public"."category_rules" k, "public"."courses" c
  WHERE r."organisation_id" = "p_organisation" AND k."id" = r."category_rule_id"
    AND c."id" = r."course_id" AND ("p_courses" IS NULL OR c."id" = ANY ("p_courses"))
    AND lower(c."category") IS DISTINCT FROM lower(k."category");
END $$;--> statement-breakpoint
CREATE FUNCTION "enrolment_rules_after_courses_added"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  "found" record;
BEGIN
  FOR "found" IN
    SELECT ch."organisation_id" AS "org", array_agg(ch."id") AS "courses" FROM "changed" ch
    WHERE ch."published" AND ch."category" IS NOT NULL GROUP BY 1 ORDER BY 1
  LOOP
    PERFORM "public"."enrolment_rules_by_category"("found"."org", "found"."courses");
  END LOOP;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE FUNCTION "enrolment_rules_after_courses_changed"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  "found" record;
BEGIN
  FOR "found" IN EXECUTE $q$
    SELECT n."organisation_id" AS "org", array_agg(n."id") AS "courses"
    FROM "new_rows" n JOIN "old_rows" o ON o."id" = n."id"
    WHERE lower(n."category") IS DISTINCT FROM lower(o."category")
      OR (n."published" AND NOT o."published" AND n."category" IS NOT NULL)
    GROUP BY 1 ORDER BY 1
  $q$ LOOP
    PERFORM "public"."enrolment_rules_by_category"("found"."org", "found"."courses");
  END LOOP;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER "courses_apply_category_rules_added" AFTER INSERT ON "courses"
REFERENCING NEW TABLE AS "changed"
FOR EACH STATEMENT EXECUTE FUNCTION "enrolment_rules_after_courses_added"();--> statement-breakpoint
CREATE TRIGGER "courses_apply_category_rules_changed" AFTER UPDATE ON "courses"
REFERENCING OLD TABLE AS "old_rows" NEW TABLE AS "new_rows"
FOR EACH STATEMENT EXECUTE FUNCTION "enrolment_rules_after_courses_changed"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
