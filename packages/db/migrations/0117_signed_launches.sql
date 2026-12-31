SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "signed_launches" (
	"launch_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"content_url" text NOT NULL,
	"launch_target_id" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"score" double precision,
	"signed_at" timestamp with time zone,
	CONSTRAINT "signed_launches_score_is_a_share" CHECK ("signed_launches"."score" between 0 and 1),
	CONSTRAINT "signed_launches_score_is_signed" CHECK (("signed_launches"."score" is null) = ("signed_launches"."signed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "signed_launches" ADD CONSTRAINT "signed_launches_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signed_launches" ADD CONSTRAINT "signed_launches_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signed_launches_attempt_opened" ON "signed_launches" USING btree ("attempt_id","opened_at");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
