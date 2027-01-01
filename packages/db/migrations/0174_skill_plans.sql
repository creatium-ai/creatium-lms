SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "skill_plan_entries" (
	"user_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"step" text NOT NULL,
	"by_learner" boolean NOT NULL,
	"by_id" uuid,
	"target_level" smallint NOT NULL,
	"level" smallint,
	"courses" text[] DEFAULT '{}' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_plan_entries_pk" PRIMARY KEY("user_id","skill_id","number"),
	CONSTRAINT "skill_plan_entries_from_one" CHECK ("skill_plan_entries"."number" > 0),
	CONSTRAINT "skill_plan_entries_step" CHECK ("skill_plan_entries"."step" in ('target', 'agree', 'note', 'end')),
	CONSTRAINT "skill_plan_entries_target_level" CHECK ("skill_plan_entries"."target_level" between 1 and 5),
	CONSTRAINT "skill_plan_entries_level" CHECK ("skill_plan_entries"."level" between 1 and 5),
	CONSTRAINT "skill_plan_entries_note" CHECK (char_length("skill_plan_entries"."note") between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "skill_plans" (
	"user_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"target_level" smallint NOT NULL,
	"state" text DEFAULT 'offered' NOT NULL,
	"offered_by_learner" boolean NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_plans_pk" PRIMARY KEY("user_id","skill_id"),
	CONSTRAINT "skill_plans_company" UNIQUE("user_id","skill_id","organisation_id"),
	CONSTRAINT "skill_plans_target_level" CHECK ("skill_plans"."target_level" between 1 and 5),
	CONSTRAINT "skill_plans_state" CHECK ("skill_plans"."state" in ('offered', 'agreed', 'ended'))
);
--> statement-breakpoint
ALTER TABLE "skill_plan_entries" ADD CONSTRAINT "skill_plan_entries_plan" FOREIGN KEY ("user_id","skill_id","organisation_id") REFERENCES "public"."skill_plans"("user_id","skill_id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_plans" ADD CONSTRAINT "skill_plans_person" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_plans" ADD CONSTRAINT "skill_plans_skill_company" FOREIGN KEY ("skill_id","organisation_id") REFERENCES "public"."skills"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "skill_plans_skill" ON "skill_plans" USING btree ("skill_id");--> statement-breakpoint
-- Hand-written: drizzle-kit cannot express triggers. What was said and agreed stays as it was.
CREATE FUNCTION "skill_plan_entries_reject_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'skill_plan_entries is append-only: add an entry instead of changing one'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "skill_plan_entries_append_only"
BEFORE UPDATE ON "skill_plan_entries"
FOR EACH ROW EXECUTE FUNCTION "skill_plan_entries_reject_update"();--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
