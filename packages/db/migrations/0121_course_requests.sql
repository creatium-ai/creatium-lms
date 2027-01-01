SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"waiting_since" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "ask_first" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "places" integer;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "requests_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "automatic" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "course_requests" ADD CONSTRAINT "course_requests_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_requests" ADD CONSTRAINT "course_requests_user_company_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_requests" ADD CONSTRAINT "course_requests_course_company_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_requests_course_user" ON "course_requests" USING btree ("course_id","user_id");--> statement-breakpoint
CREATE INDEX "course_requests_user" ON "course_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "course_requests_company" ON "course_requests" USING btree ("organisation_id");--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD CONSTRAINT "catalog_settings_places" CHECK ("course_catalog_settings"."places" between 1 and 100000);--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate functions.
-- A request ends with what it was for. Triggers see every way there is: an admin, a file, a rule, a
-- path and a directory. Once for each statement: a rule can enroll tens of thousands of people.
CREATE FUNCTION "course_requests_given"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "public"."course_requests" r USING "added" e
  WHERE r."course_id" = e."course_id" AND r."user_id" = e."user_id" AND e."removed_at" IS NULL;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER "enrolments_end_request" AFTER INSERT ON "enrolments"
  REFERENCING NEW TABLE AS "added"
  FOR EACH STATEMENT EXECUTE FUNCTION "course_requests_given"();--> statement-breakpoint
CREATE FUNCTION "course_requests_of_person"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "public"."course_requests" WHERE "user_id" = NEW."id";
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER "users_end_requests" AFTER UPDATE OF "status" ON "users"
  FOR EACH ROW WHEN (NEW."status" = 'deactivated' AND OLD."status" <> 'deactivated')
  EXECUTE FUNCTION "course_requests_of_person"();--> statement-breakpoint
CREATE FUNCTION "course_requests_of_course"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "public"."course_requests" WHERE "course_id" = NEW."id";
  RETURN NULL;
END $$;--> statement-breakpoint
-- A deleted course is unpublished in the same change.
CREATE TRIGGER "courses_end_requests" AFTER UPDATE OF "published" ON "courses"
  FOR EACH ROW WHEN (OLD."published" AND NOT NEW."published")
  EXECUTE FUNCTION "course_requests_of_course"();--> statement-breakpoint
CREATE FUNCTION "course_requests_not_offered"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "public"."course_requests" WHERE "course_id" = NEW."course_id";
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER "catalog_settings_end_requests" AFTER UPDATE OF "enabled" ON "course_catalog_settings"
  FOR EACH ROW WHEN (OLD."enabled" AND NOT NEW."enabled")
  EXECUTE FUNCTION "course_requests_not_offered"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
