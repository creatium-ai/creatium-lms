SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_surveys" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enabled" boolean NOT NULL,
	"with_names" boolean NOT NULL,
	"questions" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_surveys_questions_count" CHECK (jsonb_array_length("course_surveys"."questions") <= 5),
	CONSTRAINT "course_surveys_enabled_asks" CHECK (not "course_surveys"."enabled" or jsonb_array_length("course_surveys"."questions") > 0)
);
--> statement-breakpoint
CREATE TABLE "survey_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"user_id" uuid,
	"answered_at" timestamp with time zone,
	"shown" boolean NOT NULL,
	"waiting_for" text,
	"answers" jsonb NOT NULL,
	CONSTRAINT "survey_answers_name_and_time" CHECK (num_nonnulls("survey_answers"."user_id", "survey_answers"."answered_at") <> 1),
	CONSTRAINT "survey_answers_named_are_shown" CHECK ("survey_answers"."user_id" is null or "survey_answers"."shown")
);
--> statement-breakpoint
CREATE TABLE "survey_asked" (
	"enrolment_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	CONSTRAINT "survey_asked_outcome_known" CHECK ("survey_asked"."outcome" in ('sent', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "course_surveys" ADD CONSTRAINT "course_surveys_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_asked" ADD CONSTRAINT "survey_asked_enrolment_organisation_fk" FOREIGN KEY ("enrolment_id","organisation_id") REFERENCES "public"."enrolments"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_surveys_organisation" ON "course_surveys" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "survey_answers_course" ON "survey_answers" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "survey_answers_organisation" ON "survey_answers" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "survey_answers_user" ON "survey_answers" USING btree ("user_id") WHERE "survey_answers"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "survey_asked_organisation" ON "survey_asked" USING btree ("organisation_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
