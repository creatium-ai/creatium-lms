ALTER TABLE "library_items" ADD COLUMN "activity" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "open_in" text DEFAULT 'tab' NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "may_record" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "activity" text;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "open_in" text DEFAULT 'tab' NOT NULL;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "may_record" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_activity_fits_kind" CHECK ("library_items"."activity" is null or ("library_items"."kind" = 'link'
      and "library_items"."activity" in ('video', 'assessment', 'roleplay', 'coach', 'simulation')));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_open_in_fits_kind" CHECK ("library_items"."open_in" = 'tab' or ("library_items"."open_in" = 'frame' and "library_items"."kind" = 'link'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_may_record_fits_activity" CHECK (not "library_items"."may_record" or ("library_items"."open_in" = 'frame' and "library_items"."activity" is not null
      and "library_items"."activity" in ('roleplay', 'coach', 'simulation')));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_activity_fits_kind" CHECK ("course_items"."activity" is null or ("course_items"."kind" = 'link'
      and "course_items"."activity" in ('video', 'assessment', 'roleplay', 'coach', 'simulation')));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_open_in_fits_kind" CHECK ("course_items"."open_in" = 'tab' or ("course_items"."open_in" = 'frame' and "course_items"."kind" = 'link'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_may_record_fits_activity" CHECK (not "course_items"."may_record" or ("course_items"."open_in" = 'frame' and "course_items"."activity" is not null
      and "course_items"."activity" in ('roleplay', 'coach', 'simulation')));