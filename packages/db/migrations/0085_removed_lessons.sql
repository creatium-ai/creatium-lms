-- Saves of courses queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX "course_items_removed" ON "course_items" USING btree ("removed_at") WHERE "course_items"."removed_at" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
