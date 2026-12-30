-- open-lms:online-index course_items_removed
-- Transactional test runners use this bounded fallback.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX "course_items_removed" ON "course_items" USING btree ("removed_at") WHERE "course_items"."removed_at" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
