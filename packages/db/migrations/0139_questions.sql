SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"options" jsonb NOT NULL,
	"accepted" jsonb NOT NULL,
	"explanation" text,
	"category" text,
	"added_by" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questions_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "questions_kind_known" CHECK ("questions"."kind" in ('single', 'multiple', 'true_false', 'text')),
	CONSTRAINT "questions_text_length" CHECK (char_length("questions"."text") between 1 and 500),
	CONSTRAINT "questions_explanation_length" CHECK (char_length("questions"."explanation") <= 1000),
	CONSTRAINT "questions_category_length" CHECK (char_length("questions"."category") between 1 and 60),
	CONSTRAINT "questions_options_count" CHECK (jsonb_array_length("questions"."options") <= 8),
	CONSTRAINT "questions_accepted_count" CHECK (jsonb_array_length("questions"."accepted") <= 10)
);
--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questions_org_newest" ON "questions" USING btree ("organisation_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "questions_added_by" ON "questions" USING btree ("added_by");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
