-- Reads of an enrolment and of a person queue behind this change while it waits, so it gives up
-- after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "completed_reason" text;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "completed_day" date;--> statement-breakpoint
ALTER TABLE "enrolments" ADD COLUMN "completed_by" uuid;--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrolments_completed_by" ON "enrolments" USING btree ("completed_by") WHERE "enrolments"."completed_by" is not null;--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_mark_is_completed" CHECK ("enrolments"."completed_reason" is null or "enrolments"."completed_at" is not null);--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_mark_has_day" CHECK (("enrolments"."completed_reason" is null) = ("enrolments"."completed_day" is null));--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_mark_has_reason" CHECK ("enrolments"."completed_by" is null or "enrolments"."completed_reason" is not null);--> statement-breakpoint
ALTER TABLE "enrolments" ADD CONSTRAINT "enrolments_reason_length" CHECK (char_length("enrolments"."completed_reason") between 1 and 200);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
