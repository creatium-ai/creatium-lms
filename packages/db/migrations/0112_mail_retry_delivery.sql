SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "mail_queue" ADD COLUMN "last_delivery" uuid;
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
