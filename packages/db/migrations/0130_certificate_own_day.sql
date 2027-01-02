SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone" text;--> statement-breakpoint
-- The day it was for the person. Without a zone, or with one this server does not know, it is the day
-- in UTC: a completion never fails over its time zone.
CREATE FUNCTION public.learner_day(at timestamptz, person uuid) RETURNS date
LANGUAGE plpgsql STABLE AS $$
DECLARE
  zone text;
BEGIN
  SELECT time_zone INTO zone FROM public.users WHERE id = person;
  RETURN (at AT TIME ZONE coalesce(zone, 'UTC'))::date;
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN (at AT TIME ZONE 'UTC')::date;
END $$;
--> statement-breakpoint
-- As in 0115, with the learner's own day. Certificates already given are not changed.
CREATE OR REPLACE FUNCTION public.course_certificates_on_completion() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  policy public.course_certificate_settings%ROWTYPE;
  prior public.course_certificates%ROWTYPE;
  corrected public.course_certificates%ROWTYPE;
  started date;
  term integer;
  finished date;
  expiry date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.completed_at IS NOT DISTINCT FROM NEW.completed_at
      AND OLD.completed_day IS NOT DISTINCT FROM NEW.completed_day THEN
      RETURN NULL;
    END IF;
    -- A mark on a completion without a certificate, such as one from before they began, gives none.
    IF OLD.completed_at IS NOT NULL AND coalesce(OLD.completed_day, NEW.completed_day) IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.course_certificates
        WHERE enrolment_id = OLD.id AND organisation_id = OLD.organisation_id
          AND completed_at = OLD.completed_at AND withdrawn_at IS NULL) THEN
      RETURN NULL;
    END IF;
    -- Correcting or undoing a manual mark is not an early renewal.
    IF OLD.completed_day IS NOT NULL THEN
      UPDATE public.course_certificates SET withdrawn_at = now(), shared = false
      WHERE enrolment_id = OLD.id AND organisation_id = OLD.organisation_id
        AND completed_at = OLD.completed_at AND withdrawn_at IS NULL
      RETURNING * INTO corrected;
      IF NEW.completed_day IS NULL THEN
        corrected := NULL;
      END IF;
    END IF;
  END IF;
  IF NEW.completed_at IS NULL OR NEW.removed_at IS NOT NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO policy FROM public.course_certificate_settings
    WHERE course_id = NEW.course_id AND organisation_id = NEW.organisation_id AND enabled;
  IF NOT FOUND AND corrected.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO prior FROM public.course_certificates
    WHERE organisation_id = NEW.organisation_id AND enrolment_id = NEW.id
      AND withdrawn_at IS NULL
    ORDER BY completed_at DESC LIMIT 1;
  IF FOUND AND (prior.completed_at >= NEW.completed_at OR prior.expires_on IS NULL) THEN
    RETURN NULL;
  END IF;
  finished := coalesce(NEW.completed_day, public.learner_day(NEW.completed_at, NEW.user_id));
  term := policy.valid_for_months;
  -- A corrected day keeps the term it was earned with, also when certificates are off now.
  IF corrected.id IS NOT NULL THEN
    started := greatest(corrected.completed_on, prior.expires_on);
    term := 12 * (extract(year FROM corrected.expires_on) - extract(year FROM started))
      + extract(month FROM corrected.expires_on) - extract(month FROM started);
  END IF;
  -- Adding calendar months clamps to the last day of a shorter month.
  IF term IS NOT NULL THEN
    expiry := (greatest(finished, prior.expires_on)
      + make_interval(months => term))::date;
  END IF;
  INSERT INTO public.course_certificates
    (organisation_id, enrolment_id, completed_at, completed_on, expires_on, company, course, recipient, issued_at)
    SELECT o.id, NEW.id, NEW.completed_at, finished, expiry, o.name, c.title, n.recipient,
      CASE WHEN n.recipient IS NOT NULL THEN now() END
    FROM public.organisations o
    JOIN public.courses c ON c.organisation_id = o.id AND c.id = NEW.course_id
    JOIN public.users u ON u.organisation_id = o.id AND u.id = NEW.user_id
    CROSS JOIN LATERAL (SELECT CASE WHEN u.status = 'active'
      THEN public.course_certificate_name(u.display_name) END AS recipient) n
    WHERE o.id = NEW.organisation_id AND o.closed_at IS NULL AND c.deleted_at IS NULL
      AND u.status IN ('active', 'invited')
    ON CONFLICT (enrolment_id, completed_at) WHERE withdrawn_at IS NULL DO NOTHING;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not issue course certificate for enrolment % (SQLSTATE %)', NEW.id, SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- As in 0123, with the learner's own day.
CREATE OR REPLACE FUNCTION public.course_certificates_on_renewal() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  prior public.course_certificates%ROWTYPE;
  finished date;
BEGIN
  UPDATE public.course_renewals SET finished_at = NEW.completed_at
    WHERE enrolment_id = NEW.enrolment_id AND organisation_id = NEW.organisation_id
      AND finished_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- A failed award cannot undo the completion, as for a first one.
  BEGIN
    SELECT public.learner_day(NEW.completed_at, user_id) INTO finished FROM public.enrolments
      WHERE id = NEW.enrolment_id AND organisation_id = NEW.organisation_id;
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
SET LOCAL lock_timeout TO DEFAULT;
