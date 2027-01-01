SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "group_mode" text;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "group_set_id" uuid;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_group_set" FOREIGN KEY ("group_set_id","course_id","organisation_id") REFERENCES "public"."course_group_sets"("id","course_id","organisation_id") ON DELETE set null ("group_set_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_items_group_set_id" ON "course_items" USING btree ("group_set_id") WHERE "course_items"."group_set_id" is not null;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_group_mode_known" CHECK ("course_items"."group_mode" in ('apart', 'visible'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_group_set_has_mode" CHECK ("course_items"."group_set_id" is null or "course_items"."group_mode" is not null);--> statement-breakpoint
ALTER TABLE "collection_entries" ADD COLUMN "own_group" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD COLUMN "own_group_set_id" uuid;--> statement-breakpoint
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_own_group_of_set" CHECK ("collection_entries"."own_group_set_id" is null or "collection_entries"."own_group");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
