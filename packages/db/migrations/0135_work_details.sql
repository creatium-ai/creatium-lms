SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "work_details" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"direct_manager_id" uuid,
	"start_date" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_details_not_own_manager" CHECK ("work_details"."direct_manager_id" <> "work_details"."user_id")
);
--> statement-breakpoint
ALTER TABLE "work_details" ADD CONSTRAINT "work_details_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_details" ADD CONSTRAINT "work_details_direct_manager_organisation_fk" FOREIGN KEY ("direct_manager_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE set null ("direct_manager_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_details_direct_manager" ON "work_details" USING btree ("direct_manager_id") WHERE "work_details"."direct_manager_id" is not null;--> statement-breakpoint
CREATE INDEX "work_details_organisation" ON "work_details" USING btree ("organisation_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
