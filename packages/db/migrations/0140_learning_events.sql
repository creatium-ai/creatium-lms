SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "learning_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"item_id" uuid,
	"kind" text NOT NULL,
	"happened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_events_kind_known" CHECK ("learning_events"."kind" in ('started', 'continued', 'lesson_completed', 'course_completed'))
);
--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_events_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_events_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learning_events_org_time" ON "learning_events" USING btree ("organisation_id","happened_at","id");--> statement-breakpoint
CREATE INDEX "learning_events_user_time" ON "learning_events" USING btree ("user_id","happened_at","id");--> statement-breakpoint
CREATE INDEX "learning_events_course_time" ON "learning_events" USING btree ("course_id","happened_at","id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
