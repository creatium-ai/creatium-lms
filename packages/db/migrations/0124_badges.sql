SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "badge_awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"badge_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"earned_by" uuid,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_back_at" timestamp with time zone,
	"taken_back_by_admin" boolean DEFAULT false NOT NULL,
	CONSTRAINT "badge_awards_by_admin" CHECK (not "badge_awards"."taken_back_by_admin" or "badge_awards"."taken_back_at" is not null)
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
-- Gives the badges of these courses or paths to people who can still learn. A badge they have stays
-- as it is, and one that an admin took back comes again only by hand.
CREATE FUNCTION public.badges_give(company uuid, people uuid[], finished uuid[]) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO public.badge_awards (organisation_id, badge_id, user_id, earned_by)
  SELECT g.organisation_id, g.badge_id, u.id, coalesce(g.course_id, g.path_id)
  FROM public.badge_goals g
  JOIN public.badges b ON b.id = g.badge_id AND b.active
  JOIN public.organisations o ON o.id = g.organisation_id AND o.closed_at IS NULL
  JOIN public.users u ON u.id = ANY (people) AND u.organisation_id = g.organisation_id
    AND u.status IN ('active', 'invited')
  WHERE g.organisation_id = company AND coalesce(g.course_id, g.path_id) = ANY (finished)
    AND NOT EXISTS (SELECT 1 FROM public.badge_awards a
      WHERE a.user_id = u.id AND a.badge_id = g.badge_id AND a.taken_back_by_admin)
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
-- The badge of a path comes with a change of the path, of who is on it, or of what somebody
-- finished. Each looks at the other two, so a change of the path and a completion wait for each
-- other here. Completions do not wait for one another.
CREATE FUNCTION public.badges_path_key(path uuid) RETURNS bigint
LANGUAGE sql IMMUTABLE AS $$ SELECT hashtextextended('badges:' || path, 0) $$;
--> statement-breakpoint
-- The completion was undone. What an admin gave by hand stays, and so does the badge of a path that
-- is complete without this course. So does one whose goal was changed meanwhile, when the person
-- finished that too.
CREATE FUNCTION public.badges_undo(company uuid, person uuid, course uuid) RETURNS void
LANGUAGE sql AS $$
  UPDATE public.badge_awards held
  SET earned_by = coalesce(kept.goal, held.earned_by),
    taken_back_at = CASE WHEN kept.goal IS NULL THEN now() END
  FROM (
    SELECT a.id, CASE
      WHEN a.earned_by <> course AND public.badges_path_done(a.earned_by, person) THEN a.earned_by
      ELSE (SELECT coalesce(g.course_id, g.path_id) FROM public.badge_goals g
        WHERE g.badge_id = a.badge_id AND (
          EXISTS (SELECT 1 FROM public.enrolments e WHERE e.user_id = person
            AND e.course_id = g.course_id AND e.completed_at IS NOT NULL AND e.removed_at IS NULL)
          OR (public.badges_path_done(g.path_id, person) AND EXISTS (
            SELECT 1 FROM public.learning_path_learners l
            WHERE l.path_id = g.path_id AND l.user_id = person AND l.removed_at IS NULL))))
      END AS goal
    FROM public.badge_awards a
    WHERE a.organisation_id = company AND a.user_id = person AND a.taken_back_at IS NULL
      AND (a.earned_by = course OR a.earned_by IN (SELECT path_id
        FROM public.learning_path_courses WHERE course_id = course))
  ) kept
  WHERE held.id = kept.id
$$;
--> statement-breakpoint
-- All triggers below run as the change is saved. Saving a path takes courses out before it puts
-- others in, and in between it would look complete. And what they lock is then taken last, after the
-- lock of the enrolment rules, so that nobody waits for both the other way round.
--
-- All ways to finish a course finish the enrolment. PostgreSQL runs the block in a subtransaction,
-- so a badge that cannot be given never undoes the completion. It waits a little for the same person
-- finishing another course of the path at this moment, and for a change of the path.
CREATE FUNCTION public.badges_on_completion() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '2s' AS $$
DECLARE
  paths uuid[];
  path uuid;
BEGIN
  IF NEW.completed_at IS NULL THEN
    PERFORM public.badges_undo(NEW.organisation_id, NEW.user_id, NEW.course_id);
    RETURN NULL;
  END IF;
  -- Somebody who was taken off the course gets nothing for it, as with its certificate. And most
  -- companies have no badge that comes by itself.
  IF NEW.removed_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.badge_goals
    WHERE organisation_id = NEW.organisation_id) THEN
    RETURN NULL;
  END IF;
  PERFORM public.badges_give(NEW.organisation_id, ARRAY[NEW.user_id], ARRAY[NEW.course_id]);
  SELECT array_agg(DISTINCT g.path_id ORDER BY g.path_id) INTO paths
  FROM public.badge_goals g
  JOIN public.learning_path_courses pc ON pc.path_id = g.path_id AND pc.course_id = NEW.course_id
  WHERE g.organisation_id = NEW.organisation_id;
  FOREACH path IN ARRAY coalesce(paths, '{}') LOOP
    PERFORM pg_advisory_xact_lock_shared(public.badges_path_key(path));
    -- Only now: somebody may have been given the path in the meantime.
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.learning_path_learners l
      WHERE l.path_id = path AND l.user_id = NEW.user_id AND l.removed_at IS NULL);
    -- Two last courses finished at one moment: the second waits, and then sees the first.
    PERFORM pg_advisory_xact_lock(hashtextextended('badges:' || path || ':' || NEW.user_id, 0));
    IF public.badges_path_done(path, NEW.user_id) THEN
      PERFORM public.badges_give(NEW.organisation_id, ARRAY[NEW.user_id], ARRAY[path]);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not give the badges of enrolment % (SQLSTATE %)', NEW.id, SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_completed_insert AFTER INSERT ON public.enrolments
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.badges_on_completion();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_completed_update AFTER UPDATE ON public.enrolments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN ((OLD.completed_at IS NULL) <> (NEW.completed_at IS NULL))
  EXECUTE FUNCTION public.badges_on_completion();
--> statement-breakpoint
-- Somebody is given a path whose courses they all finished before.
CREATE FUNCTION public.badges_on_path() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '2s' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.badge_goals WHERE path_id = NEW.path_id) THEN
    PERFORM pg_advisory_xact_lock(public.badges_path_key(NEW.path_id));
    -- Given and taken away again in one change.
    IF public.badges_path_done(NEW.path_id, NEW.user_id) AND EXISTS (
      SELECT 1 FROM public.learning_path_learners l
      WHERE l.path_id = NEW.path_id AND l.user_id = NEW.user_id AND l.removed_at IS NULL) THEN
      PERFORM public.badges_give(NEW.organisation_id, ARRAY[NEW.user_id], ARRAY[NEW.path_id]);
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not give the badges of path % (SQLSTATE %)', NEW.path_id, SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_path_given_insert AFTER INSERT ON public.learning_path_learners
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.removed_at IS NULL)
  EXECUTE FUNCTION public.badges_on_path();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_path_given_update AFTER UPDATE ON public.learning_path_learners
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.removed_at IS NOT NULL AND NEW.removed_at IS NULL)
  EXECUTE FUNCTION public.badges_on_path();
--> statement-breakpoint
-- The courses of these paths are others now, or open to people or not: somebody may have finished
-- all there is. Nobody loses a badge by it.
CREATE FUNCTION public.badges_of_paths(paths uuid[]) RETURNS void
LANGUAGE plpgsql SET lock_timeout = '2s' AS $$
DECLARE
  goal record;
  people uuid[];
BEGIN
  FOR goal IN SELECT DISTINCT path_id, organisation_id FROM public.badge_goals
    WHERE path_id = ANY (paths) ORDER BY path_id LOOP
    PERFORM pg_advisory_xact_lock(public.badges_path_key(goal.path_id));
    SELECT array_agg(l.user_id) INTO people FROM public.learning_path_learners l
    WHERE l.path_id = goal.path_id AND l.removed_at IS NULL
      AND public.badges_path_done(goal.path_id, l.user_id);
    PERFORM public.badges_give(goal.organisation_id, people, ARRAY[goal.path_id]);
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not give the badges of changed paths (SQLSTATE %)', SQLSTATE;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.badges_on_path_course() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.badges_of_paths(ARRAY[coalesce(NEW.path_id, OLD.path_id)]);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_path_course_out AFTER DELETE ON public.learning_path_courses
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.badges_on_path_course();
--> statement-breakpoint
-- A course that is added can complete nothing, but for the first one of a path that had none.
CREATE CONSTRAINT TRIGGER badges_path_course_in AFTER INSERT ON public.learning_path_courses
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.position = 0)
  EXECUTE FUNCTION public.badges_on_path_course();
--> statement-breakpoint
CREATE FUNCTION public.badges_on_published() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.badges_of_paths(ARRAY(SELECT path_id FROM public.learning_path_courses
    WHERE course_id = NEW.id));
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER badges_course_published AFTER UPDATE ON public.courses
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.published <> NEW.published)
  EXECUTE FUNCTION public.badges_on_published();
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
