CREATE TABLE "mail_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"host" text NOT NULL,
	"port" integer NOT NULL,
	"secure" boolean NOT NULL,
	"username" text NOT NULL,
	"sealed_password" text,
	"sealed_with" text,
	"from_name" text NOT NULL,
	"from_address" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_settings_singleton" CHECK ("mail_settings"."id" = 1),
	CONSTRAINT "mail_settings_port" CHECK ("mail_settings"."port" between 1 and 65535),
	CONSTRAINT "mail_settings_login" CHECK (("mail_settings"."username" = '') = ("mail_settings"."sealed_password" is null)
        and ("mail_settings"."sealed_password" is null) = ("mail_settings"."sealed_with" is null))
);
--> statement-breakpoint
CREATE TABLE "mail_test_attempts" (
	"user_id" uuid NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mail_settings" ADD CONSTRAINT "mail_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_test_attempts" ADD CONSTRAINT "mail_test_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_test_attempts_user" ON "mail_test_attempts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mail_test_attempts_expiry" ON "mail_test_attempts" USING btree ("attempted_at");