SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- First: the new table has a key that points at it.
ALTER TABLE "own_fields" ADD CONSTRAINT "own_fields_value_target" UNIQUE("id","organisation_id","about","kind","is_unique");--> statement-breakpoint
CREATE TABLE "person_field_values" (
	"field_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"about" text DEFAULT 'person' NOT NULL,
	"kind" text NOT NULL,
	"is_unique" boolean NOT NULL,
	"text_value" text,
	"number_value" numeric(15, 4),
	"date_value" date,
	"option_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_field_values_pk" PRIMARY KEY("field_id","user_id"),
	CONSTRAINT "person_field_values_text_length" CHECK (char_length("person_field_values"."text_value") between 1 and 200),
	CONSTRAINT "person_field_values_is_a_number" CHECK ("person_field_values"."number_value" <> 'NaN'),
	CONSTRAINT "person_field_values_fits_kind" CHECK (num_nonnulls("person_field_values"."text_value", "person_field_values"."number_value", "person_field_values"."date_value", "person_field_values"."option_id") = 1
      and case "person_field_values"."kind" when 'text' then "person_field_values"."text_value" is not null
        when 'number' then "person_field_values"."number_value" is not null
        when 'date' then "person_field_values"."date_value" is not null
        else "person_field_values"."option_id" is not null end)
);
--> statement-breakpoint
ALTER TABLE "person_field_values" ADD CONSTRAINT "person_field_values_field_organisation_fk" FOREIGN KEY ("field_id","organisation_id","about","kind","is_unique") REFERENCES "public"."own_fields"("id","organisation_id","about","kind","is_unique") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "person_field_values" ADD CONSTRAINT "person_field_values_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_field_values" ADD CONSTRAINT "person_field_values_option_field_fk" FOREIGN KEY ("option_id","field_id","organisation_id") REFERENCES "public"."own_field_options"("id","field_id","organisation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_field_values_user" ON "person_field_values" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "person_field_values_text" ON "person_field_values" USING btree ("field_id",lower("text_value"),"user_id") WHERE "person_field_values"."text_value" is not null;--> statement-breakpoint
CREATE INDEX "person_field_values_number" ON "person_field_values" USING btree ("field_id","number_value","user_id") WHERE "person_field_values"."number_value" is not null;--> statement-breakpoint
CREATE INDEX "person_field_values_date" ON "person_field_values" USING btree ("field_id","date_value","user_id") WHERE "person_field_values"."date_value" is not null;--> statement-breakpoint
CREATE INDEX "person_field_values_option" ON "person_field_values" USING btree ("option_id") WHERE "person_field_values"."option_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "person_field_values_unique_text" ON "person_field_values" USING btree ("field_id",lower("text_value")) WHERE "person_field_values"."is_unique";--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
