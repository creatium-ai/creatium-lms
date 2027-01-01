SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code" text;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code_listed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "join_code_in_company" ON "course_catalog_settings" USING btree ("organisation_id","join_code") WHERE "course_catalog_settings"."join_code" is not null;--> statement-breakpoint
-- A course that people join with a code has requests too. They end when neither way is left.
DROP TRIGGER "catalog_settings_end_requests" ON "course_catalog_settings";--> statement-breakpoint
CREATE TRIGGER "catalog_settings_end_requests" AFTER UPDATE OF "enabled", "join_code" ON "course_catalog_settings"
  FOR EACH ROW WHEN ((OLD."enabled" OR OLD."join_code" IS NOT NULL) AND NOT NEW."enabled" AND NEW."join_code" IS NULL)
  EXECUTE FUNCTION "course_requests_not_offered"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
