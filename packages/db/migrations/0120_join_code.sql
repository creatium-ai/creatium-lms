SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code" text;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "course_catalog_settings" ADD COLUMN "join_code_listed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "join_code_in_company" ON "course_catalog_settings" USING btree ("organisation_id","join_code") WHERE "course_catalog_settings"."join_code" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
