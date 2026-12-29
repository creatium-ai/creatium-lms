SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "own_field_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"field_kind" text DEFAULT 'choice' NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "own_field_options_id_field_id_organisation_id_unique" UNIQUE("id","field_id","organisation_id"),
	CONSTRAINT "own_field_options_only_of_a_list" CHECK ("own_field_options"."field_kind" = 'choice'),
	CONSTRAINT "own_field_options_name_length" CHECK (char_length("own_field_options"."name") between 1 and 100),
	CONSTRAINT "own_field_options_position_from_zero" CHECK ("own_field_options"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "own_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"about" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"position" integer NOT NULL,
	"is_unique" boolean DEFAULT false NOT NULL,
	"managers_see" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "own_fields_id_organisation_id_kind_unique" UNIQUE("id","organisation_id","kind"),
	CONSTRAINT "own_fields_about_known" CHECK ("own_fields"."about" in ('person', 'course')),
	CONSTRAINT "own_fields_kind_known" CHECK ("own_fields"."kind" in ('text', 'number', 'date', 'choice')),
	CONSTRAINT "own_fields_name_length" CHECK (char_length("own_fields"."name") between 1 and 60),
	CONSTRAINT "own_fields_position_from_zero" CHECK ("own_fields"."position" >= 0),
	CONSTRAINT "own_fields_only_text_is_unique" CHECK (not "own_fields"."is_unique" or "own_fields"."kind" = 'text')
);
--> statement-breakpoint
ALTER TABLE "own_field_options" ADD CONSTRAINT "own_field_options_field_organisation_fk" FOREIGN KEY ("field_id","organisation_id","field_kind") REFERENCES "public"."own_fields"("id","organisation_id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "own_fields" ADD CONSTRAINT "own_fields_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "own_field_options_field_lower_name" ON "own_field_options" USING btree ("field_id",lower("name"));--> statement-breakpoint
CREATE INDEX "own_field_options_organisation" ON "own_field_options" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "own_fields_org_about_lower_name" ON "own_fields" USING btree ("organisation_id","about",lower("name"));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
