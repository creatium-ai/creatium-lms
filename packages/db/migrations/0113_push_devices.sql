SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "push_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"key_hash" text NOT NULL,
	"platform" text NOT NULL,
	"time_zone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_devices_platform" CHECK ("push_devices"."platform" in ('android', 'ios')),
	CONSTRAINT "push_devices_token_length" CHECK (length("push_devices"."token") between 1 and 4096)
);
--> statement-breakpoint
ALTER TABLE "notification_receipts" ADD COLUMN "pushed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_user_company_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_devices_token" ON "push_devices" USING btree (md5("token"));--> statement-breakpoint
CREATE INDEX "push_devices_owner" ON "push_devices" USING btree ("organisation_id","user_id","seen_at");--> statement-breakpoint
CREATE INDEX "notification_receipts_pending_push" ON "notification_receipts" USING btree ("sent_at","user_id") WHERE "notification_receipts"."opened_at" is null and "notification_receipts"."pushed_at" is null;--> statement-breakpoint
CREATE INDEX "notification_receipts_last_push" ON "notification_receipts" USING btree ("user_id","pushed_at") WHERE "notification_receipts"."pushed_at" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
