SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "meeting_servers" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"address" text NOT NULL,
	"sealed_key" text NOT NULL,
	"sealed_with" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_by" uuid,
	CONSTRAINT "meeting_servers_provider_known" CHECK ("meeting_servers"."provider" in ('bigbluebutton')),
	CONSTRAINT "meeting_servers_address_https" CHECK ("meeting_servers"."address" ~ '^https://' and char_length("meeting_servers"."address") <= 400)
);
--> statement-breakpoint
ALTER TABLE "session_dates" DROP CONSTRAINT "session_dates_is_somewhere";--> statement-breakpoint
ALTER TABLE "session_dates" ADD COLUMN "in_meeting_room" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session_sign_ups" ADD COLUMN "joined_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_servers" ADD CONSTRAINT "meeting_servers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_servers" ADD CONSTRAINT "meeting_servers_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_dates" ADD CONSTRAINT "session_dates_is_somewhere" CHECK ("session_dates"."place" is not null or "session_dates"."link" is not null or "session_dates"."in_meeting_room");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
