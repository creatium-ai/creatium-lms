SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "lti_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"tool_id" uuid NOT NULL,
	"start_hash" text NOT NULL,
	"bind_hash" text,
	"target_link_uri" text NOT NULL,
	"data" uuid DEFAULT gen_random_uuid() NOT NULL,
	"authenticated_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"nonce" text,
	"outcome" text,
	"title" text,
	"url" text,
	"params" text
);
--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "lti_params" text;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "lti_params" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "lti_params" text;--> statement-breakpoint
ALTER TABLE "lti_tools" ADD COLUMN "deep_link_url" text;--> statement-breakpoint
ALTER TABLE "lti_choices" ADD CONSTRAINT "lti_choices_tool_fk" FOREIGN KEY ("tool_id","organisation_id") REFERENCES "public"."lti_tools"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_choices" ADD CONSTRAINT "lti_choices_user_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lti_choices_nonce" ON "lti_choices" USING btree ("tool_id","nonce");--> statement-breakpoint
CREATE INDEX "lti_choices_expiry" ON "lti_choices" USING btree ("organisation_id","expires_at");--> statement-breakpoint
CREATE INDEX "lti_choices_user" ON "lti_choices" USING btree ("user_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
