SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lesson_marks" DROP CONSTRAINT "lesson_marks_enrolment_item";--> statement-breakpoint
ALTER TABLE "lesson_marks" ADD COLUMN "set_aside_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_marks_counted" ON "lesson_marks" USING btree ("enrolment_id","item_id") WHERE "lesson_marks"."set_aside_at" is null;--> statement-breakpoint
CREATE INDEX "lesson_marks_enrolment" ON "lesson_marks" USING btree ("enrolment_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
