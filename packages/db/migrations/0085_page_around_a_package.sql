SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_page_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_page_fits_kind";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_page_fits_kind" CHECK (case "library_items"."kind" when 'page' then "library_items"."page_id" is not null
      when 'scorm' then true else "library_items"."page_id" is null end);--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_page_fits_kind" CHECK (case "course_items"."kind" when 'page' then "course_items"."page_id" is not null
      when 'scorm' then true else "course_items"."page_id" is null end);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
