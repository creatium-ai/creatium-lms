CREATE TABLE "course_email_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_email_settings" ADD CONSTRAINT "course_email_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate functions.
-- Whoever gets a course, or gets it back, is told of it by email when their company has that on.
-- A trigger sees all of them, in the transaction of the change: by hand, and by a rule or a learning
-- path, which "enrolment_rules_enrol" does inside the database. The ten minutes put courses given
-- together into one email. The key has the moment, so a course that comes back is told of again.
CREATE FUNCTION "course_emails_added"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "public"."mail_queue" ("organisation_id", "user_id", "kind", "course_id", "key", "send_at")
  SELECT e."organisation_id", e."user_id", 'course_assigned', e."course_id",
    'course_assigned ' || e."id" || ' ' || now(), now() + interval '10 minutes'
  FROM "added" e
  JOIN "public"."course_email_settings" s ON s."organisation_id" = e."organisation_id"
  -- An enrollment that was made earlier comes from a backup or from another server.
  WHERE e."created_at" = now() AND e."removed_at" IS NULL AND e."completed_at" IS NULL
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;--> statement-breakpoint
-- Once for each statement: a rule can enroll tens of thousands of people in one.
CREATE TRIGGER "enrolments_email_added" AFTER INSERT ON "enrolments"
  REFERENCING NEW TABLE AS "added"
  FOR EACH STATEMENT EXECUTE FUNCTION "course_emails_added"();--> statement-breakpoint
CREATE FUNCTION "course_emails_restored"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "public"."mail_queue" ("organisation_id", "user_id", "kind", "course_id", "key", "send_at")
  SELECT NEW."organisation_id", NEW."user_id", 'course_assigned', NEW."course_id",
    'course_assigned ' || NEW."id" || ' ' || now(), now() + interval '10 minutes'
  FROM "public"."course_email_settings" s
  WHERE s."organisation_id" = NEW."organisation_id"
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;--> statement-breakpoint
-- What was taken away in this same transaction was never gone, as when a directory writes a group anew.
CREATE TRIGGER "enrolments_email_restored" AFTER UPDATE OF "removed_at" ON "enrolments"
  FOR EACH ROW WHEN (NEW."removed_at" IS NULL AND OLD."removed_at" <> now() AND NEW."completed_at" IS NULL)
  EXECUTE FUNCTION "course_emails_restored"();
