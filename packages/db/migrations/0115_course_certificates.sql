SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- A pending row preserves the earned day and term. Never fall back to an email address.
CREATE FUNCTION public.course_certificate_name(raw_name text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN char_length(btrim(raw_name)) BETWEEN 1 AND 200
    AND normalize(raw_name, NFKC) NOT LIKE '%@%'
    AND raw_name !~ '[[:cntrl:]]' AND raw_name COLLATE "pg_c_utf8" ~ '[[:alpha:]]'
    AND raw_name !~ U&'[\00AD\061C\200B\200E\200F\2060\202A-\202E\2066-\2069\FEFF]'
    THEN btrim(raw_name) END
$$;
--> statement-breakpoint
CREATE TABLE "course_certificate_settings" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"valid_for_months" integer,
	CONSTRAINT "certificate_term" CHECK ("course_certificate_settings"."valid_for_months" between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "course_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"completed_on" date NOT NULL,
	"expires_on" date,
	"company" text NOT NULL,
	"course" text NOT NULL,
	"recipient" text,
	"issued_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"shared" boolean DEFAULT false NOT NULL,
	CONSTRAINT "certificate_expiration" CHECK ("course_certificates"."expires_on" is null or "course_certificates"."expires_on" > "course_certificates"."completed_on"),
	CONSTRAINT "certificate_recipient" CHECK (("course_certificates"."recipient" is null) = ("course_certificates"."issued_at" is null)),
	CONSTRAINT "certificate_private_pending" CHECK (not "course_certificates"."shared" or ("course_certificates"."issued_at" is not null and "course_certificates"."withdrawn_at" is null)),
	CONSTRAINT "certificate_safe_recipient" CHECK ("course_certificates"."recipient" is not distinct from public.course_certificate_name("course_certificates"."recipient"))
);
--> statement-breakpoint
ALTER TABLE "course_certificate_settings" ADD CONSTRAINT "certificate_settings_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_certificates" ADD CONSTRAINT "certificate_enrolment" FOREIGN KEY ("enrolment_id","organisation_id") REFERENCES "public"."enrolments"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "certificate_of_company" ON "course_certificates" USING btree ("organisation_id","completed_on");--> statement-breakpoint
CREATE INDEX "certificate_of_enrolment" ON "course_certificates" USING btree ("enrolment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "certificate_completion" ON "course_certificates" USING btree ("enrolment_id","completed_at") WHERE "course_certificates"."withdrawn_at" is null;--> statement-breakpoint
-- All completion writers finish the enrolment, including manual marks, LTI and bulk settlement.
-- PostgreSQL runs this block in a subtransaction. A failed award cannot undo the completion.
CREATE FUNCTION public.course_certificates_on_completion() RETURNS trigger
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
  finished := coalesce(NEW.completed_day, (NEW.completed_at AT TIME ZONE 'UTC')::date);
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
CREATE TRIGGER course_certificates_completed_insert AFTER INSERT ON public.enrolments
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.course_certificates_on_completion();
--> statement-breakpoint
CREATE TRIGGER course_certificates_completed_update AFTER UPDATE OF completed_at, completed_day ON public.enrolments
  FOR EACH ROW WHEN (OLD.completed_at IS NOT NULL OR NEW.completed_at IS NOT NULL)
  EXECUTE FUNCTION public.course_certificates_on_completion();
--> statement-breakpoint
CREATE FUNCTION public.course_certificates_after_naming() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
DECLARE
  person text;
BEGIN
  person := public.course_certificate_name(NEW.display_name);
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
CREATE TRIGGER course_certificates_name_updated AFTER UPDATE OF display_name, status ON public.users
  FOR EACH ROW WHEN (NEW.display_name IS NOT NULL
    AND (OLD.display_name, OLD.status) IS DISTINCT FROM (NEW.display_name, NEW.status))
  EXECUTE FUNCTION public.course_certificates_after_naming();
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
