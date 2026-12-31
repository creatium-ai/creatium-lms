SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_catalog_settings" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD CONSTRAINT "catalog_settings_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalog_enabled_in_company" ON "course_catalog_settings" USING btree ("organisation_id","course_id") WHERE "course_catalog_settings"."enabled";--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
