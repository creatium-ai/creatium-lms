SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "brand_icons" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_icons_content_type_known" CHECK ("brand_icons"."content_type" in ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "brand_icons_size" CHECK (octet_length("brand_icons"."bytes") between 1 and 614400)
);
--> statement-breakpoint
ALTER TABLE "brand_icons" ADD CONSTRAINT "brand_icons_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;
