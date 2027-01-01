SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "import_uid" text;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "import_part" text;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "import_hash" text;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_import" UNIQUE("organisation_id","import_uid","import_part");--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_import_is_whole" CHECK (num_nonnulls("calendar_events"."import_uid", "calendar_events"."import_part", "calendar_events"."import_hash") in (0, 3));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
