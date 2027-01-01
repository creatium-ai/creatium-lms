-- A picture of the company's own for a badge. The version of the app before this one draws the shape.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "badge_pictures" (
	"badge_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"version" uuid NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_pictures_type" CHECK ("badge_pictures"."content_type" in ('image/png', 'image/jpeg')),
	CONSTRAINT "badge_pictures_size" CHECK (octet_length("badge_pictures"."bytes") between 1 and 196608)
);
--> statement-breakpoint
ALTER TABLE "badge_pictures" ADD CONSTRAINT "badge_pictures_badge" FOREIGN KEY ("badge_id","organisation_id") REFERENCES "public"."badges"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "badge_pictures_of_company" ON "badge_pictures" USING btree ("organisation_id","version");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
