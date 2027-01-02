SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_wikis" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_wikis_page_unique" UNIQUE("page_id")
);
--> statement-breakpoint
ALTER TABLE "course_wikis" ADD CONSTRAINT "course_wikis_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_wikis" ADD CONSTRAINT "course_wikis_page_fk" FOREIGN KEY ("page_id","organisation_id") REFERENCES "public"."lesson_pages"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
