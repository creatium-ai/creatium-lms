SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lti_addons" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "lti_addons" ADD CONSTRAINT "lti_addons_icon_png" CHECK ("lti_addons"."icon" like 'data:image/png;base64,%' and char_length("lti_addons"."icon") <= 65536);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
