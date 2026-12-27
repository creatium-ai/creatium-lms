-- Provisional schema for local tests. No numbered migration or journal entry yet.
CREATE TABLE public.course_certificate_settings (
  course_id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  valid_for_months integer,
  CONSTRAINT certificate_term CHECK (valid_for_months BETWEEN 1 AND 120),
  CONSTRAINT certificate_settings_course FOREIGN KEY (course_id, organisation_id)
    REFERENCES public.courses (id, organisation_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.course_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  enrolment_id uuid NOT NULL,
  completed_at timestamptz NOT NULL,
  completed_on date NOT NULL,
  expires_on date,
  company text NOT NULL,
  course text NOT NULL,
  recipient text,
  issued_at timestamptz,
  withdrawn_at timestamptz,
  shared boolean NOT NULL DEFAULT false,
  CONSTRAINT certificate_enrolment FOREIGN KEY (enrolment_id, organisation_id)
    REFERENCES public.enrolments (id, organisation_id) ON DELETE CASCADE,
  CONSTRAINT certificate_expiration CHECK (expires_on IS NULL OR expires_on > completed_on),
  CONSTRAINT certificate_recipient CHECK ((recipient IS NULL) = (issued_at IS NULL)),
  CONSTRAINT certificate_private_pending CHECK (NOT shared OR (issued_at IS NOT NULL AND withdrawn_at IS NULL))
);
--> statement-breakpoint
-- An undone manual mark may later be entered again for the very same day.
CREATE UNIQUE INDEX certificate_completion ON public.course_certificates (enrolment_id, completed_at)
  WHERE withdrawn_at IS NULL;
--> statement-breakpoint
-- A pending row preserves the earned day and term. Never fall back to an email address.
CREATE FUNCTION public.certificate_name(raw_name text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN char_length(btrim(raw_name)) BETWEEN 1 AND 200
    AND normalize(raw_name, NFKC) NOT LIKE '%@%'
    AND raw_name !~ '[[:cntrl:]]' AND raw_name COLLATE "pg_c_utf8" ~ '[[:alpha:]]'
    AND raw_name !~ U&'[\00AD\061C\200B\200E\200F\2060\202A-\202E\2066-\2069\FEFF]'
    THEN btrim(raw_name) END
$$;
--> statement-breakpoint
ALTER TABLE public.course_certificates ADD CONSTRAINT certificate_safe_recipient
  CHECK (recipient IS NOT DISTINCT FROM public.certificate_name(recipient));
--> statement-breakpoint
-- All completion writers finish the enrolment, including manual marks, LTI and bulk settlement.
-- PostgreSQL runs this block in a subtransaction. A failed award cannot undo the completion.
CREATE FUNCTION public.certificate_on_completion() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  policy public.course_certificate_settings%ROWTYPE;
  prior public.course_certificates%ROWTYPE;
  finished date;
  expiry date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.completed_at IS NOT DISTINCT FROM NEW.completed_at
      AND OLD.completed_day IS NOT DISTINCT FROM NEW.completed_day THEN
      RETURN NULL;
    END IF;
    -- Correcting or undoing a manual mark is not an early renewal.
    IF OLD.completed_day IS NOT NULL THEN
      UPDATE public.course_certificates SET withdrawn_at = now(), shared = false
      WHERE enrolment_id = OLD.id AND organisation_id = OLD.organisation_id
        AND completed_at = OLD.completed_at AND withdrawn_at IS NULL;
    END IF;
  END IF;
  IF NEW.completed_at IS NULL OR NEW.removed_at IS NOT NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO policy FROM public.course_certificate_settings
    WHERE course_id = NEW.course_id AND organisation_id = NEW.organisation_id AND enabled;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO prior FROM public.course_certificates
    WHERE organisation_id = NEW.organisation_id AND enrolment_id = NEW.id
      AND withdrawn_at IS NULL
    ORDER BY completed_at DESC LIMIT 1;
  IF FOUND AND (prior.completed_at >= NEW.completed_at OR prior.expires_on IS NULL) THEN
    RETURN NULL;
  END IF;
  finished := coalesce(NEW.completed_day, (NEW.completed_at AT TIME ZONE 'UTC')::date);
  -- Adding calendar months clamps to the last day of a shorter month.
  IF policy.valid_for_months IS NOT NULL THEN
    expiry := (greatest(finished, prior.expires_on)
      + make_interval(months => policy.valid_for_months))::date;
  END IF;
  INSERT INTO public.course_certificates
    (organisation_id, enrolment_id, completed_at, completed_on, expires_on, company, course, recipient, issued_at)
    SELECT o.id, NEW.id, NEW.completed_at, finished, expiry, o.name, c.title, n.recipient,
      CASE WHEN n.recipient IS NOT NULL THEN now() END
    FROM public.organisations o
    JOIN public.courses c ON c.organisation_id = o.id AND c.id = NEW.course_id
    JOIN public.users u ON u.organisation_id = o.id AND u.id = NEW.user_id
    CROSS JOIN LATERAL (SELECT public.certificate_name(u.display_name) AS recipient) n
    WHERE o.id = NEW.organisation_id AND o.closed_at IS NULL AND c.deleted_at IS NULL
      AND u.status = 'active'
    ON CONFLICT (enrolment_id, completed_at) WHERE withdrawn_at IS NULL DO NOTHING;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not issue course certificate (SQLSTATE %)', SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER certificate_completed_insert AFTER INSERT ON public.enrolments
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.certificate_on_completion();
--> statement-breakpoint
CREATE TRIGGER certificate_completed_update AFTER UPDATE OF completed_at, completed_day ON public.enrolments
  FOR EACH ROW WHEN (OLD.completed_at IS NOT NULL OR NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.certificate_on_completion();
--> statement-breakpoint
CREATE FUNCTION public.certificate_after_naming() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  person text;
BEGIN
  person := public.certificate_name(NEW.display_name);
  IF person IS NOT NULL AND NEW.status = 'active' THEN
    UPDATE public.course_certificates a SET recipient = person, issued_at = now()
    FROM public.enrolments e JOIN public.organisations o ON o.id = e.organisation_id
    WHERE e.id = a.enrolment_id AND e.organisation_id = a.organisation_id
      AND e.organisation_id = NEW.organisation_id AND e.user_id = NEW.id
      AND e.removed_at IS NULL AND o.closed_at IS NULL
      AND a.issued_at IS NULL AND a.withdrawn_at IS NULL;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not release pending certificates (SQLSTATE %)', SQLSTATE;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER certificate_name_updated AFTER UPDATE OF display_name ON public.users
  FOR EACH ROW WHEN (NEW.display_name IS NOT NULL AND OLD.display_name IS DISTINCT FROM NEW.display_name)
  EXECUTE FUNCTION public.certificate_after_naming();
