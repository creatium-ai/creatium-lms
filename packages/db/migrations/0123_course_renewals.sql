SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_renewals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"certificate_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "lti_earlier_results" (
	"attempt_id" uuid NOT NULL,
	"line_item_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"score_given" double precision,
	"score_maximum" double precision,
	"comment" text,
	"activity_progress" text NOT NULL,
	"grading_progress" text NOT NULL,
	"scored_at" timestamp (6) with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "lti_earlier_results_pk" PRIMARY KEY("attempt_id","line_item_id")
);
--> statement-breakpoint
ALTER TABLE "attempts" DROP CONSTRAINT "attempts_number_positive";--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "past_item_id" uuid;--> statement-breakpoint
ALTER TABLE "course_renewals" ADD CONSTRAINT "course_renewals_enrolment_fk" FOREIGN KEY ("enrolment_id","organisation_id") REFERENCES "public"."enrolments"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_renewals" ADD CONSTRAINT "course_renewals_certificate_fk" FOREIGN KEY ("certificate_id") REFERENCES "public"."course_certificates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_earlier_results" ADD CONSTRAINT "lti_earlier_results_attempt_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_earlier_results" ADD CONSTRAINT "lti_earlier_results_line_item_fk" FOREIGN KEY ("line_item_id","organisation_id") REFERENCES "public"."lti_line_items"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "course_renewals_one_open" ON "course_renewals" USING btree ("enrolment_id") WHERE "course_renewals"."finished_at" is null;--> statement-breakpoint
CREATE INDEX "course_renewals_enrolment" ON "course_renewals" USING btree ("enrolment_id");--> statement-breakpoint
CREATE INDEX "course_renewals_certificate" ON "course_renewals" USING btree ("certificate_id");--> statement-breakpoint
CREATE INDEX "lti_earlier_results_line_item" ON "lti_earlier_results" USING btree ("line_item_id");--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_past_item_organisation_fk" FOREIGN KEY ("past_item_id","organisation_id") REFERENCES "public"."course_items"("id","organisation_id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE INDEX "attempts_past_item" ON "attempts" USING btree ("past_item_id") WHERE "attempts"."past_item_id" is not null;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_number_or_set_aside" CHECK ("attempts"."number" >= 1 and "attempts"."past_item_id" is null or "attempts"."number" < 0 and "attempts"."item_id" is null) NOT VALID;--> statement-breakpoint
-- An attempt set aside is the record of an earlier round. An older version of the app, or a player
-- still open from then, updates no row here, so it cannot write over what was reached.
CREATE FUNCTION public.attempts_keep_set_aside() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER attempts_keep_set_aside BEFORE UPDATE ON public.attempts
  FOR EACH ROW WHEN (OLD.number < 0) EXECUTE FUNCTION public.attempts_keep_set_aside();
--> statement-breakpoint
-- The same for what a package saved in that round.
CREATE FUNCTION public.attempts_keep_package_data() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.attempts WHERE id = OLD.attempt_id AND number < 0) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER scorm_attempts_keep_set_aside BEFORE UPDATE ON public.scorm_attempts
  FOR EACH ROW EXECUTE FUNCTION public.attempts_keep_package_data();
--> statement-breakpoint
CREATE TRIGGER cmi5_registrations_keep_set_aside BEFORE UPDATE ON public.cmi5_registrations
  FOR EACH ROW EXECUTE FUNCTION public.attempts_keep_package_data();
--> statement-breakpoint
-- The course's own attempt is finished by every way to finish a course. Its first completion is on
-- the enrolment and never moves, so a renewal is finished here. The name keeps it out of a move.
CREATE FUNCTION public.course_certificates_on_renewal() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  prior public.course_certificates%ROWTYPE;
  finished date := (NEW.completed_at AT TIME ZONE 'UTC')::date;
BEGIN
  UPDATE public.course_renewals SET finished_at = NEW.completed_at
    WHERE enrolment_id = NEW.enrolment_id AND organisation_id = NEW.organisation_id
      AND finished_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- A failed award cannot undo the completion, as for a first one.
  BEGIN
    SELECT * INTO prior FROM public.course_certificates
      WHERE organisation_id = NEW.organisation_id AND enrolment_id = NEW.enrolment_id
        AND withdrawn_at IS NULL
      ORDER BY completed_at DESC LIMIT 1;
    IF FOUND AND (prior.completed_at >= NEW.completed_at OR prior.expires_on IS NULL) THEN
      RETURN NULL;
    END IF;
    -- Early: from the old expiry day. Late: from the day the course was finished again.
    -- Certificates switched off meanwhile, or a person taken off the course: none is given.
    INSERT INTO public.course_certificates
      (organisation_id, enrolment_id, completed_at, completed_on, expires_on, company, course, recipient, issued_at)
      SELECT o.id, e.id, NEW.completed_at, finished,
        (greatest(finished, prior.expires_on) + make_interval(months => p.valid_for_months))::date,
        o.name, c.title, n.recipient, CASE WHEN n.recipient IS NOT NULL THEN now() END
      FROM public.enrolments e
      JOIN public.organisations o ON o.id = e.organisation_id
      JOIN public.courses c ON c.id = e.course_id AND c.organisation_id = o.id
      JOIN public.course_certificate_settings p
        ON p.course_id = c.id AND p.organisation_id = o.id AND p.enabled
      JOIN public.users u ON u.id = e.user_id AND u.organisation_id = o.id
      CROSS JOIN LATERAL (SELECT CASE WHEN u.status = 'active'
        THEN public.course_certificate_name(u.display_name) END AS recipient) n
      WHERE e.id = NEW.enrolment_id AND e.organisation_id = NEW.organisation_id
        AND e.removed_at IS NULL AND o.closed_at IS NULL AND c.deleted_at IS NULL
        AND u.status IN ('active', 'invited')
        -- A first completion of this very moment has its own trigger.
        AND e.completed_at IS DISTINCT FROM NEW.completed_at
      ON CONFLICT (enrolment_id, completed_at) WHERE withdrawn_at IS NULL DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Could not renew the certificate of enrolment % (SQLSTATE %)', NEW.enrolment_id, SQLSTATE;
  END;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER course_certificates_renewed_insert AFTER INSERT ON public.attempts
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL AND NEW.item_id IS NULL AND NEW.number > 0)
  EXECUTE FUNCTION public.course_certificates_on_renewal();
--> statement-breakpoint
CREATE TRIGGER course_certificates_renewed_update AFTER UPDATE OF completed_at ON public.attempts
  FOR EACH ROW WHEN (OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL
    AND NEW.item_id IS NULL AND NEW.number > 0)
  EXECUTE FUNCTION public.course_certificates_on_renewal();
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
