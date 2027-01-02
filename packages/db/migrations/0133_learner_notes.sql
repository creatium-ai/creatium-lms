SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "learner_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid,
	"item_id" uuid,
	"text" text NOT NULL,
	"at_seconds" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_notes_text_length" CHECK (char_length("learner_notes"."text") between 1 and 2000),
	CONSTRAINT "learner_notes_at_seconds" CHECK ("learner_notes"."at_seconds" between 0 and 359999),
	CONSTRAINT "learner_notes_version" CHECK ("learner_notes"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "learner_notes" ADD CONSTRAINT "learner_notes_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_notes" ADD CONSTRAINT "learner_notes_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_notes" ADD CONSTRAINT "learner_notes_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE set null ("course_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_notes" ADD CONSTRAINT "learner_notes_item_organisation_fk" FOREIGN KEY ("item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE set null ("item_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learner_notes_mine" ON "learner_notes" USING btree ("organisation_id","user_id","course_id");--> statement-breakpoint
CREATE INDEX "learner_notes_course" ON "learner_notes" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "learner_notes_item" ON "learner_notes" USING btree ("item_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
