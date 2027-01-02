SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_group_members" (
	"group_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_group_members_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "course_group_set_groups" (
	"set_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	CONSTRAINT "course_group_set_groups_pk" PRIMARY KEY("set_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "course_group_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_group_sets_place" UNIQUE("id","course_id","organisation_id"),
	CONSTRAINT "course_group_sets_name_length" CHECK (char_length("course_group_sets"."name") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "course_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_groups_place" UNIQUE("id","course_id","organisation_id"),
	CONSTRAINT "course_groups_name_length" CHECK (char_length("course_groups"."name") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "course_group_members" ADD CONSTRAINT "course_group_members_group" FOREIGN KEY ("group_id","course_id","organisation_id") REFERENCES "public"."course_groups"("id","course_id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_group_members" ADD CONSTRAINT "course_group_members_enrolment" FOREIGN KEY ("user_id","course_id") REFERENCES "public"."enrolments"("user_id","course_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_group_set_groups" ADD CONSTRAINT "course_group_set_groups_set" FOREIGN KEY ("set_id","course_id","organisation_id") REFERENCES "public"."course_group_sets"("id","course_id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_group_set_groups" ADD CONSTRAINT "course_group_set_groups_group_fk" FOREIGN KEY ("group_id","course_id","organisation_id") REFERENCES "public"."course_groups"("id","course_id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_group_sets" ADD CONSTRAINT "course_group_sets_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_groups" ADD CONSTRAINT "course_groups_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_group_members_person" ON "course_group_members" USING btree ("user_id","course_id");--> statement-breakpoint
CREATE INDEX "course_group_set_groups_group" ON "course_group_set_groups" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "course_group_sets_name" ON "course_group_sets" USING btree ("course_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "course_groups_name" ON "course_groups" USING btree ("course_id",lower("name"));--> statement-breakpoint
-- Whatever ends an enrollment, a person, a rule, a path or a directory, ends the places in its groups.
-- Whoever adds people holds their enrollments first, so this never misses one added meanwhile.
CREATE FUNCTION public.course_groups_on_removal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.course_group_members
    WHERE user_id = NEW.user_id AND course_id = NEW.course_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER course_groups_enrolment_removed AFTER UPDATE OF removed_at ON public.enrolments
  FOR EACH ROW WHEN (NEW.removed_at IS NOT NULL AND OLD.removed_at IS NULL)
  EXECUTE FUNCTION public.course_groups_on_removal();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
