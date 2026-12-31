SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "notification_receipts" (
	"organisation_id" uuid NOT NULL,
	"notification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_at" timestamp with time zone,
	CONSTRAINT "notification_receipts_notification_id_user_id_pk" PRIMARY KEY("notification_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"audience" text NOT NULL,
	"audience_name" text NOT NULL,
	"team_id" uuid,
	"audience_course_id" uuid,
	"course_id" uuid,
	"send_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "notifications_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "notifications_audience" CHECK ("notifications"."audience" in ('everyone','team','course')),
	CONSTRAINT "notifications_title" CHECK (char_length("notifications"."title") between 1 and 80),
	CONSTRAINT "notifications_message" CHECK (char_length("notifications"."message") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "notification_receipts" ADD CONSTRAINT "notification_receipts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_receipts" ADD CONSTRAINT "notification_receipts_notification_company_fk" FOREIGN KEY ("notification_id","organisation_id") REFERENCES "public"."notifications"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_receipts" ADD CONSTRAINT "notification_receipts_user_company_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_team_company_fk" FOREIGN KEY ("team_id","organisation_id") REFERENCES "public"."org_units"("id","organisation_id") ON DELETE set null ("team_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_audience_company_fk" FOREIGN KEY ("audience_course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE set null ("audience_course_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_course_company_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE set null ("course_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_receipts_list" ON "notification_receipts" USING btree ("organisation_id","user_id","sent_at","notification_id");--> statement-breakpoint
CREATE INDEX "notification_receipts_unopened" ON "notification_receipts" USING btree ("organisation_id","user_id") WHERE "notification_receipts"."opened_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_list" ON "notifications" USING btree ("organisation_id","send_at","id");--> statement-breakpoint
CREATE INDEX "notifications_due" ON "notifications" USING btree ("send_at","id") WHERE "notifications"."sent_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_team" ON "notifications" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "notifications_audience_course" ON "notifications" USING btree ("audience_course_id");--> statement-breakpoint
CREATE INDEX "notifications_course" ON "notifications" USING btree ("course_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
