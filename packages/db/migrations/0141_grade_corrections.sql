SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "grade_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"score" integer,
	"reason" text NOT NULL,
	"corrected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"corrected_by" uuid,
	CONSTRAINT "grade_corrections_attempt_number_unique" UNIQUE("attempt_id","number"),
	CONSTRAINT "grade_corrections_number_positive" CHECK ("grade_corrections"."number" >= 1),
	CONSTRAINT "grade_corrections_score_in_range" CHECK ("grade_corrections"."score" between 0 and 100),
	CONSTRAINT "grade_corrections_reason_length" CHECK (char_length("grade_corrections"."reason") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "grade_corrections" ADD CONSTRAINT "grade_corrections_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_corrections" ADD CONSTRAINT "grade_corrections_corrected_by_users_id_fk" FOREIGN KEY ("corrected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grade_corrections" ADD CONSTRAINT "grade_corrections_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "grade_corrections_corrected_by" ON "grade_corrections" USING btree ("corrected_by") WHERE "grade_corrections"."corrected_by" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
