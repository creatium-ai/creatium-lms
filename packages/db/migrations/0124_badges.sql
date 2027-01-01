SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "badge_awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"badge_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"earned_by" uuid,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_back_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "badge_goals" (
	"badge_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid,
	"path_id" uuid,
	CONSTRAINT "badge_goals_one" CHECK (num_nonnulls("badge_goals"."course_id", "badge_goals"."path_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "badges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"about" text NOT NULL,
	"shape" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badges_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "badges_name" CHECK (char_length("badges"."name") between 1 and 80),
	CONSTRAINT "badges_about" CHECK (char_length("badges"."about") between 1 and 500),
	CONSTRAINT "badges_shape" CHECK ("badges"."shape" in ('round', 'shield', 'hexagon', 'star'))
);
--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_badge" FOREIGN KEY ("badge_id","organisation_id") REFERENCES "public"."badges"("id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_person" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_goals" ADD CONSTRAINT "badge_goals_badge" FOREIGN KEY ("badge_id","organisation_id") REFERENCES "public"."badges"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_goals" ADD CONSTRAINT "badge_goals_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_goals" ADD CONSTRAINT "badge_goals_path" FOREIGN KEY ("path_id","organisation_id") REFERENCES "public"."learning_paths"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "badge_awards_held" ON "badge_awards" USING btree ("badge_id","user_id") WHERE "badge_awards"."taken_back_at" is null;--> statement-breakpoint
CREATE INDEX "badge_awards_of_person" ON "badge_awards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "badge_awards_of_company" ON "badge_awards" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "badge_goals_of_company" ON "badge_goals" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "badge_goals_of_course" ON "badge_goals" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "badge_goals_of_path" ON "badge_goals" USING btree ("path_id");--> statement-breakpoint
CREATE INDEX "badges_list" ON "badges" USING btree ("organisation_id","created_at","id");--> statement-breakpoint
-- Hand-written from here on: drizzle-kit cannot express functions and triggers.
-- Gives the badges of these courses or paths to one person who can still learn. A badge they have
-- stays as it is.
CREATE FUNCTION public.badges_give(company uuid, person uuid, finished uuid[]) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO public.badge_awards (organisation_id, badge_id, user_id, earned_by)
  SELECT g.organisation_id, g.badge_id, u.id, coalesce(g.course_id, g.path_id)
  FROM public.badge_goals g
  JOIN public.badges b ON b.id = g.badge_id AND b.active
  JOIN public.organisations o ON o.id = g.organisation_id AND o.closed_at IS NULL
  JOIN public.users u ON u.id = person AND u.organisation_id = g.organisation_id
    AND u.status IN ('active', 'invited')
  WHERE g.organisation_id = company AND coalesce(g.course_id, g.path_id) = ANY (finished)
  ON CONFLICT (badge_id, user_id) WHERE taken_back_at IS NULL DO NOTHING
$$;
--> statement-breakpoint
-- Every published course of the path is finished, and there is one: as the LMS counts a path.
CREATE FUNCTION public.badges_path_done(path uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT count(*) > 0 AND count(*) = count(e.completed_at)
  FROM public.learning_path_courses pc
  JOIN public.courses c ON c.id = pc.course_id AND c.published
  LEFT JOIN public.enrolments e ON e.user_id = person AND e.course_id = pc.course_id
  WHERE pc.path_id = path
$$;
--> statement-breakpoint
-- All ways to finish a course finish the enrolment. PostgreSQL runs the block in a subtransaction,
-- so a badge that cannot be given never undoes the completion. It waits a little for the same person
-- finishing another course of the path at this moment, and for nobody else for long.
CREATE FUNCTION public.badges_on_completion() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '2s' AS $$
DECLARE
  paths uuid[];
  path uuid;
BEGIN
  -- Most companies have no badge that comes by itself.
  IF NEW.completed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.badge_goals
    WHERE organisation_id = NEW.organisation_id) THEN
    RETURN NULL;
  END IF;
  -- The completion was undone. What an admin gave by hand stays.
  IF NEW.completed_at IS NULL THEN
    UPDATE public.badge_awards SET taken_back_at = now()
    WHERE organisation_id = NEW.organisation_id AND user_id = NEW.user_id AND taken_back_at IS NULL
      AND (earned_by = NEW.course_id OR earned_by IN (SELECT path_id
        FROM public.learning_path_courses WHERE course_id = NEW.course_id));
    RETURN NULL;
  END IF;
  PERFORM public.badges_give(NEW.organisation_id, NEW.user_id, ARRAY[NEW.course_id]);
  SELECT array_agg(g.path_id ORDER BY g.path_id) INTO paths
  FROM public.badge_goals g
  JOIN public.learning_path_courses pc ON pc.path_id = g.path_id AND pc.course_id = NEW.course_id
  JOIN public.learning_path_learners l ON l.path_id = g.path_id AND l.user_id = NEW.user_id
    AND l.removed_at IS NULL
  WHERE g.organisation_id = NEW.organisation_id;
  FOREACH path IN ARRAY coalesce(paths, '{}') LOOP
    -- Two last courses finished at one moment: the second waits, and then sees the first.
    PERFORM pg_advisory_xact_lock(hashtextextended('badges:' || path || ':' || NEW.user_id, 0));
    IF public.badges_path_done(path, NEW.user_id) THEN
      PERFORM public.badges_give(NEW.organisation_id, NEW.user_id, ARRAY[path]);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not give the badges of enrolment % (SQLSTATE %)', NEW.id, SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER badges_completed_insert AFTER INSERT ON public.enrolments
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.badges_on_completion();
--> statement-breakpoint
CREATE TRIGGER badges_completed_update AFTER UPDATE OF completed_at ON public.enrolments
  FOR EACH ROW WHEN ((OLD.completed_at IS NULL) <> (NEW.completed_at IS NULL))
  EXECUTE FUNCTION public.badges_on_completion();
--> statement-breakpoint
-- Somebody is given a path whose courses they all finished before.
CREATE FUNCTION public.badges_on_path() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.badge_goals WHERE path_id = NEW.path_id)
    AND public.badges_path_done(NEW.path_id, NEW.user_id) THEN
    PERFORM public.badges_give(NEW.organisation_id, NEW.user_id, ARRAY[NEW.path_id]);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not give the badges of path % (SQLSTATE %)', NEW.path_id, SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER badges_path_given_insert AFTER INSERT ON public.learning_path_learners
  FOR EACH ROW WHEN (NEW.removed_at IS NULL)
  EXECUTE FUNCTION public.badges_on_path();
--> statement-breakpoint
CREATE TRIGGER badges_path_given_update AFTER UPDATE OF removed_at ON public.learning_path_learners
  FOR EACH ROW WHEN (OLD.removed_at IS NOT NULL AND NEW.removed_at IS NULL)
  EXECUTE FUNCTION public.badges_on_path();
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
