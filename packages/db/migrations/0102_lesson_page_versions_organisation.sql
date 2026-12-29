SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX "lesson_page_versions_organisation" ON "lesson_page_versions" USING btree ("organisation_id") WHERE "lesson_page_versions"."kept_at" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
