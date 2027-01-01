SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_skills" (
	"course_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	CONSTRAINT "course_skills_course_id_skill_id_pk" PRIMARY KEY("course_id","skill_id")
);
--> statement-breakpoint
ALTER TABLE "course_skills" ADD CONSTRAINT "course_skills_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_skills" ADD CONSTRAINT "course_skills_skill_company" FOREIGN KEY ("skill_id","organisation_id") REFERENCES "public"."skills"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_skills_skill" ON "course_skills" USING btree ("skill_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
