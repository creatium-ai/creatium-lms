SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "report_schedules" (
	"report_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"every" text NOT NULL,
	"code_roles" boolean DEFAULT false NOT NULL,
	"next_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_schedules_pk" PRIMARY KEY("report_id","user_id"),
	CONSTRAINT "report_schedules_every" CHECK ("report_schedules"."every" in ('week', 'month'))
);
--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_report" FOREIGN KEY ("report_id","organisation_id") REFERENCES "public"."saved_reports"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_user" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_schedules_person" ON "report_schedules" USING btree ("user_id","organisation_id");--> statement-breakpoint
CREATE INDEX "report_schedules_next" ON "report_schedules" USING btree ("next_at");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
