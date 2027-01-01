SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "lti_shared_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"name" text NOT NULL,
	"issuer" text,
	"client_id" text,
	"deployment_id" text,
	"authentication_url" text,
	"token_url" text,
	"jwks_url" text,
	"kid" uuid NOT NULL,
	"public_jwk" jsonb NOT NULL,
	"sealed_private_key" text NOT NULL,
	"send_scores" boolean DEFAULT false NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lti_shared_courses_id_organisation_id_unique" UNIQUE("id","organisation_id"),
	CONSTRAINT "lti_shared_courses_name_length" CHECK (char_length("lti_shared_courses"."name") between 1 and 200),
	CONSTRAINT "lti_shared_courses_sealed" CHECK ("lti_shared_courses"."sealed_private_key" ~ '^v1\.'),
	CONSTRAINT "lti_shared_courses_all_or_nothing" CHECK (num_nonnulls("lti_shared_courses"."issuer", "lti_shared_courses"."client_id", "lti_shared_courses"."deployment_id", "lti_shared_courses"."authentication_url", "lti_shared_courses"."token_url", "lti_shared_courses"."jwks_url") in (0, 6))
);
--> statement-breakpoint
CREATE TABLE "lti_shared_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"shared_course_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"line_item" text,
	"score_sent" text,
	"score_failures" integer DEFAULT 0 NOT NULL,
	"score_after" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lti_shared_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"shared_course_id" uuid NOT NULL,
	"user_id" uuid,
	"state_hash" text NOT NULL,
	"nonce_hash" text NOT NULL,
	"browser_hash" text NOT NULL,
	"answered_at" timestamp with time zone,
	"token_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "lti_shared_visits_session_has_person" CHECK (("lti_shared_visits"."token_hash" is null) = ("lti_shared_visits"."user_id" is null))
);
--> statement-breakpoint
ALTER TABLE "lti_shared_courses" ADD CONSTRAINT "lti_shared_courses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_shared_courses" ADD CONSTRAINT "lti_shared_courses_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_shared_people" ADD CONSTRAINT "lti_shared_people_course_fk" FOREIGN KEY ("shared_course_id","organisation_id") REFERENCES "public"."lti_shared_courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_shared_people" ADD CONSTRAINT "lti_shared_people_user_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_shared_visits" ADD CONSTRAINT "lti_shared_visits_course_fk" FOREIGN KEY ("shared_course_id","organisation_id") REFERENCES "public"."lti_shared_courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lti_shared_visits" ADD CONSTRAINT "lti_shared_visits_user_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lti_shared_courses_org" ON "lti_shared_courses" USING btree ("organisation_id","created_at","id");--> statement-breakpoint
CREATE INDEX "lti_shared_courses_course" ON "lti_shared_courses" USING btree ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lti_shared_people_subject" ON "lti_shared_people" USING btree ("shared_course_id","issuer","subject");--> statement-breakpoint
CREATE UNIQUE INDEX "lti_shared_people_user" ON "lti_shared_people" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lti_shared_visits_state" ON "lti_shared_visits" USING btree ("state_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "lti_shared_visits_token" ON "lti_shared_visits" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "lti_shared_visits_expiry" ON "lti_shared_visits" USING btree ("shared_course_id","expires_at");--> statement-breakpoint
CREATE INDEX "lti_shared_visits_user" ON "lti_shared_visits" USING btree ("user_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
