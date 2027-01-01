SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "lti_addons" (
	"tool_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"maker" text NOT NULL,
	"description" text,
	"asked" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lti_addons_domain" UNIQUE("organisation_id","domain"),
	CONSTRAINT "lti_addons_domain_length" CHECK (char_length("lti_addons"."domain") between 1 and 253),
	CONSTRAINT "lti_addons_maker_length" CHECK (char_length("lti_addons"."maker") between 1 and 200),
	CONSTRAINT "lti_addons_asked_object" CHECK (jsonb_typeof("lti_addons"."asked") = 'object')
);
--> statement-breakpoint
ALTER TABLE "lti_addons" ADD CONSTRAINT "lti_addons_tool_fk" FOREIGN KEY ("tool_id","organisation_id") REFERENCES "public"."lti_tools"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
