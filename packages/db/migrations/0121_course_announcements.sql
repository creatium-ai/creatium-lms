SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_announcements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "course_announcements_title" CHECK (char_length("course_announcements"."title") between 1 and 80),
	CONSTRAINT "course_announcements_text" CHECK (char_length("course_announcements"."text") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "course_announcements" ADD CONSTRAINT "course_announcements_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_announcements_list" ON "course_announcements" USING btree ("organisation_id","course_id","created_at","id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
