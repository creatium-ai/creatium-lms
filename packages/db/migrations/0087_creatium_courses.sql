SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "creatium_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"asked_by" uuid,
	"via" text,
	"title" text NOT NULL,
	"description" text,
	"request" jsonb,
	"request_digest" text NOT NULL,
	"status" text DEFAULT 'making' NOT NULL,
	"problem" text,
	"key_changed_at" timestamp with time zone,
	"job_id" text,
	"lesson_id" text,
	"course_id" uuid,
	"claim" uuid,
	"next_look_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creatium_courses_status" CHECK ("creatium_courses"."status" in ('making', 'ready', 'failed')),
	CONSTRAINT "creatium_courses_problem" CHECK (("creatium_courses"."status" = 'failed') = ("creatium_courses"."problem" is not null))
);
--> statement-breakpoint
ALTER TABLE "creatium_courses" ADD CONSTRAINT "creatium_courses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creatium_courses" ADD CONSTRAINT "creatium_courses_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creatium_courses" ADD CONSTRAINT "creatium_courses_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "creatium_courses_due" ON "creatium_courses" USING btree ("next_look_at") WHERE "creatium_courses"."status" = 'making';--> statement-breakpoint
CREATE INDEX "creatium_courses_asked" ON "creatium_courses" USING btree ("organisation_id","asked_by","created_at");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
