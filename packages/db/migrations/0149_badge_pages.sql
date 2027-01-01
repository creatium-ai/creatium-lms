-- The public page of a badge somebody has. None until its owner turns it on, and the version of the
-- app before this one never does.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "badge_awards" ADD COLUMN "page_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "badge_awards_page" ON "badge_awards" USING btree ("page_key") WHERE "badge_awards"."page_key" is not null;--> statement-breakpoint
ALTER TABLE "badge_awards" ADD CONSTRAINT "badge_awards_page_key" CHECK ("badge_awards"."page_key" ~ '^[A-Za-z0-9_-]{43}$');--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
