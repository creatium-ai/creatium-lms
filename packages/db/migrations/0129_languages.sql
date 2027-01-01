SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "organisations" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "language" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;