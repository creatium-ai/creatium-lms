SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "lesson_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"marked_by" uuid,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_marks_enrolment_item" UNIQUE("enrolment_id","item_id"),
	CONSTRAINT "lesson_marks_reason_length" CHECK (char_length("lesson_marks"."reason") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "lesson_marks" ADD CONSTRAINT "lesson_marks_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_marks" ADD CONSTRAINT "lesson_marks_enrolment_organisation_fk" FOREIGN KEY ("enrolment_id","organisation_id") REFERENCES "public"."enrolments"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_marks" ADD CONSTRAINT "lesson_marks_item_organisation_fk" FOREIGN KEY ("item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_marks_item" ON "lesson_marks" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "lesson_marks_organisation" ON "lesson_marks" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "lesson_marks_marked_by" ON "lesson_marks" USING btree ("marked_by") WHERE "lesson_marks"."marked_by" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
