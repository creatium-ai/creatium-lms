SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_glossaries" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"suggestions" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "course_terms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"term" text NOT NULL,
	"meaning" text NOT NULL,
	"state" text NOT NULL,
	"suggested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_terms_term" CHECK (char_length("course_terms"."term") between 1 and 80),
	CONSTRAINT "course_terms_meaning" CHECK (char_length("course_terms"."meaning") between 1 and 400),
	CONSTRAINT "course_terms_state" CHECK ("course_terms"."state" in ('accepted', 'waiting', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "course_glossaries" ADD CONSTRAINT "course_glossaries_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_terms" ADD CONSTRAINT "course_terms_suggested_by_users_id_fk" FOREIGN KEY ("suggested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_terms" ADD CONSTRAINT "course_terms_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_glossaries_organisation" ON "course_glossaries" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "course_terms_list" ON "course_terms" USING btree ("organisation_id","course_id","state","created_at");--> statement-breakpoint
CREATE INDEX "course_terms_suggested_by" ON "course_terms" USING btree ("suggested_by","course_id") WHERE "course_terms"."suggested_by" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "course_terms_once" ON "course_terms" USING btree ("course_id",lower("term")) WHERE "course_terms"."state" = 'accepted';--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
