SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "desktop_app" boolean DEFAULT false NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
