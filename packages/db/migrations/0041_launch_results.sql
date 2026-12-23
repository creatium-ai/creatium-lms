CREATE TABLE "launch_results" (
	"launch_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"score" double precision,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "launch_results_score_is_a_share" CHECK ("launch_results"."score" between 0 and 1)
);
--> statement-breakpoint
ALTER TABLE "launch_results" ADD CONSTRAINT "launch_results_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "launch_results" ADD CONSTRAINT "launch_results_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "launch_results_attempt_recorded" ON "launch_results" USING btree ("attempt_id","recorded_at");