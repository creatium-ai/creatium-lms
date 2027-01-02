SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"webhook_id" uuid NOT NULL,
	"event" text NOT NULL,
	"user_id" uuid,
	"course_id" uuid,
	"course_title" text,
	"certificate_id" uuid,
	"happened_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"send_at" timestamp with time zone DEFAULT now() NOT NULL,
	"http_status" integer,
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "webhook_deliveries_state" CHECK ("webhook_deliveries"."state" in ('waiting', 'sent', 'failed')),
	CONSTRAINT "webhook_deliveries_ended_with_date" CHECK (("webhook_deliveries"."state" = 'waiting') = ("webhook_deliveries"."ended_at" is null)),
	CONSTRAINT "webhook_deliveries_failure_code" CHECK ("webhook_deliveries"."failure" ~ '^[A-Z_]{1,40}$')
);
--> statement-breakpoint
CREATE TABLE "webhook_subjects" (
	"webhook_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"subject" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_subjects_pk" PRIMARY KEY("webhook_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"tool_id" uuid,
	"directory_ids" boolean DEFAULT false NOT NULL,
	"url" text NOT NULL,
	"events" text[] NOT NULL,
	"sealed_secret" text NOT NULL,
	"sealed_with" text NOT NULL,
	"old_sealed_secret" text,
	"old_sealed_with" text,
	"old_secret_until" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhooks_id_organisation" UNIQUE("id","organisation_id"),
	CONSTRAINT "webhooks_url" UNIQUE("organisation_id","url"),
	CONSTRAINT "webhooks_one_kind_of_ids" CHECK (not "webhooks"."directory_ids" or "webhooks"."tool_id" is null),
	CONSTRAINT "webhooks_https" CHECK ("webhooks"."url" like 'https://%'),
	CONSTRAINT "webhooks_old_secret" CHECK (num_nonnulls("webhooks"."old_sealed_secret", "webhooks"."old_sealed_with", "webhooks"."old_secret_until") in (0, 3))
);
--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_fk" FOREIGN KEY ("webhook_id","organisation_id") REFERENCES "public"."webhooks"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_user_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subjects" ADD CONSTRAINT "webhook_subjects_webhook_fk" FOREIGN KEY ("webhook_id","organisation_id") REFERENCES "public"."webhooks"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_subjects" ADD CONSTRAINT "webhook_subjects_user_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_tool_fk" FOREIGN KEY ("tool_id","organisation_id") REFERENCES "public"."lti_tools"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_newest" ON "webhook_deliveries" USING btree ("webhook_id","created_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_open" ON "webhook_deliveries" USING btree ("webhook_id","send_at") WHERE "webhook_deliveries"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_ended" ON "webhook_deliveries" USING btree ("ended_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_user" ON "webhook_deliveries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_course" ON "webhook_deliveries" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_subjects_webhook_subject" ON "webhook_subjects" USING btree ("webhook_id","subject");--> statement-breakpoint
CREATE INDEX "webhook_subjects_user" ON "webhook_subjects" USING btree ("user_id");--> statement-breakpoint
-- Hand-written: drizzle-kit does not generate functions.
-- Adds a message for each webhook of the company that asks for it. Triggers call it in the
-- transaction of the change, so every way to enroll or finish is told of: by hand, a rule, a path, a
-- file or a directory. A message that cannot be added never undoes the change itself.
CREATE FUNCTION public.webhooks_tell(
  company uuid, told_event text, person uuid, about uuid, happened timestamptz, award uuid
) RETURNS void
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
BEGIN
  -- Most companies have none. Asked first, because a block that catches costs a savepoint.
  IF NOT EXISTS (SELECT 1 FROM public.webhooks WHERE organisation_id = company) THEN
    RETURN;
  END IF;
  BEGIN
    INSERT INTO public.webhook_deliveries
      (organisation_id, webhook_id, event, user_id, course_id, course_title, certificate_id, happened_at)
    SELECT company, w.id, told_event, person, c.id, c.title, award, happened
    FROM public.webhooks w
    JOIN public.courses c ON c.id = about AND c.organisation_id = company
    WHERE w.organisation_id = company AND told_event = ANY (w.events);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'A webhook message could not be added (%).', SQLSTATE;
  END;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.webhooks_on_enrolments() RETURNS trigger
LANGUAGE plpgsql SET lock_timeout = '250ms' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.webhooks) THEN
    RETURN NULL;
  END IF;
  BEGIN
    INSERT INTO public.webhook_deliveries
      (organisation_id, webhook_id, event, user_id, course_id, course_title, happened_at)
    SELECT e.organisation_id, w.id, 'person.enrolled', e.user_id, e.course_id, c.title, e.created_at
    FROM added e
    JOIN public.webhooks w ON w.organisation_id = e.organisation_id
      AND 'person.enrolled' = ANY (w.events)
    JOIN public.courses c ON c.id = e.course_id
    -- An enrollment that was made earlier comes from a backup or from another server.
    WHERE e.created_at = now() AND e.removed_at IS NULL AND e.completed_at IS NULL;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Webhook messages could not be added (%).', SQLSTATE;
  END;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- Once for each statement: a rule can enroll tens of thousands of people in one.
CREATE TRIGGER enrolments_webhooks_added AFTER INSERT ON public.enrolments
  REFERENCING NEW TABLE AS added
  FOR EACH STATEMENT EXECUTE FUNCTION public.webhooks_on_enrolments();
--> statement-breakpoint
CREATE FUNCTION public.webhooks_on_enrolment_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.webhooks_tell(NEW.organisation_id, TG_ARGV[0], NEW.user_id, NEW.course_id,
    CASE TG_ARGV[0] WHEN 'course.completed' THEN NEW.completed_at ELSE now() END, NULL);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- What was taken away in this same transaction was never gone, as when a directory writes a group anew.
CREATE TRIGGER enrolments_webhooks_restored AFTER UPDATE OF removed_at ON public.enrolments
  FOR EACH ROW WHEN (NEW.removed_at IS NULL AND OLD.removed_at <> now() AND NEW.completed_at IS NULL)
  EXECUTE FUNCTION public.webhooks_on_enrolment_change('person.enrolled');
--> statement-breakpoint
CREATE TRIGGER enrolments_webhooks_completed AFTER UPDATE OF completed_at ON public.enrolments
  FOR EACH ROW WHEN (OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL AND NEW.removed_at IS NULL)
  EXECUTE FUNCTION public.webhooks_on_enrolment_change('course.completed');
--> statement-breakpoint
-- A course taken again to renew a certificate: the first completion stays on the enrolment.
CREATE FUNCTION public.webhooks_on_renewal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.webhooks_tell(e.organisation_id, 'course.completed', e.user_id, e.course_id,
    NEW.finished_at, NULL)
  FROM public.enrolments e WHERE e.id = NEW.enrolment_id;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER course_renewals_webhooks AFTER UPDATE OF finished_at ON public.course_renewals
  FOR EACH ROW WHEN (OLD.finished_at IS NULL AND NEW.finished_at IS NOT NULL)
  EXECUTE FUNCTION public.webhooks_on_renewal();
--> statement-breakpoint
CREATE FUNCTION public.webhooks_on_certificate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A certificate given earlier was copied: from another server, or to correct its dates.
  IF NEW.issued_at = now() THEN
    PERFORM public.webhooks_tell(e.organisation_id, 'certificate.given', e.user_id, e.course_id,
      NEW.issued_at, NEW.id)
    FROM public.enrolments e WHERE e.id = NEW.enrolment_id;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER course_certificates_webhooks_given AFTER INSERT ON public.course_certificates
  FOR EACH ROW WHEN (NEW.issued_at IS NOT NULL)
  EXECUTE FUNCTION public.webhooks_on_certificate();
--> statement-breakpoint
-- It waited for the person's name.
CREATE TRIGGER course_certificates_webhooks_named AFTER UPDATE OF issued_at ON public.course_certificates
  FOR EACH ROW WHEN (OLD.issued_at IS NULL AND NEW.issued_at IS NOT NULL)
  EXECUTE FUNCTION public.webhooks_on_certificate();
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
