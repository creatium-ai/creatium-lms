-- Unnumbered local preview only, loaded by disposable tests.
CREATE TABLE public.course_catalog_settings (
  course_id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  CONSTRAINT catalog_settings_course FOREIGN KEY (course_id, organisation_id)
    REFERENCES public.courses (id, organisation_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX catalog_enabled_in_company ON public.course_catalog_settings (organisation_id, course_id)
  WHERE enabled;
