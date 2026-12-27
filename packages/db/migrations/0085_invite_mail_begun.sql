-- The link behind an invite is read here, and waits behind this change while it waits itself, so it
-- gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "person_invites" ADD COLUMN "mail_begun_at" timestamp with time zone;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
