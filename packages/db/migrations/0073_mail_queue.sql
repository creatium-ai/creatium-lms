CREATE TABLE "mail_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"course_id" uuid,
	"key" text NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"held" boolean DEFAULT false NOT NULL,
	"send_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"refusals" integer DEFAULT 0 NOT NULL,
	"give_up_at" timestamp with time zone,
	"claim" uuid,
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "mail_queue_key" UNIQUE("organisation_id","key"),
	CONSTRAINT "mail_queue_state_known" CHECK ("mail_queue"."state" in ('waiting', 'sending', 'sent', 'failed', 'unsure')),
	CONSTRAINT "mail_queue_claimed_to_send" CHECK ("mail_queue"."state" <> 'sending' or "mail_queue"."claim" is not null),
	CONSTRAINT "mail_queue_failure_is_a_code" CHECK ("mail_queue"."failure" ~ '^[A-Z_]{1,40}( [0-9]{1,4})?$'),
	CONSTRAINT "mail_queue_ended_with_date" CHECK (("mail_queue"."state" in ('waiting', 'sending')) = ("mail_queue"."ended_at" is null))
);
--> statement-breakpoint
CREATE TABLE "mail_queue_look" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"looked_at" timestamp with time zone NOT NULL,
	"written_by" text NOT NULL,
	CONSTRAINT "mail_queue_look_one_row" CHECK ("mail_queue_look"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "mail_queue_turn" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"after_organisation_id" uuid DEFAULT '00000000-0000-0000-0000-000000000000' NOT NULL,
	"paused_until" timestamp with time zone,
	"pauses" integer DEFAULT 0 NOT NULL,
	"paused_since" timestamp with time zone,
	CONSTRAINT "mail_queue_turn_one_row" CHECK ("mail_queue_turn"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "mail_queue" ADD CONSTRAINT "mail_queue_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_queue" ADD CONSTRAINT "mail_queue_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_queue" ADD CONSTRAINT "mail_queue_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_queue_user" ON "mail_queue" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mail_queue_course" ON "mail_queue" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "mail_queue_claim" ON "mail_queue" USING btree ("claim");--> statement-breakpoint
CREATE INDEX "mail_queue_open" ON "mail_queue" USING btree ("organisation_id",("tries" > 0),"send_at") WHERE "mail_queue"."ended_at" is null and not "mail_queue"."held";