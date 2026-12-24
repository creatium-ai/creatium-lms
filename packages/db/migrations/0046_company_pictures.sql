CREATE TABLE "admin_home_pictures" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_home_pictures_content_type_known" CHECK ("admin_home_pictures"."content_type" in ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "admin_home_pictures_size" CHECK (octet_length("admin_home_pictures"."bytes") between 1 and 614400)
);
--> statement-breakpoint
CREATE TABLE "sign_in_pictures" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_pictures_content_type_known" CHECK ("sign_in_pictures"."content_type" in ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "sign_in_pictures_size" CHECK (octet_length("sign_in_pictures"."bytes") between 1 and 614400)
);
--> statement-breakpoint
ALTER TABLE "admin_home_pictures" ADD CONSTRAINT "admin_home_pictures_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sign_in_pictures" ADD CONSTRAINT "sign_in_pictures_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;