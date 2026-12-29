SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "waiting_course_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"about" text NOT NULL,
	"change" jsonb NOT NULL,
	"modules_revision" integer,
	"asked_by" uuid,
	"via" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "waiting_course_changes_about" CHECK ("waiting_course_changes"."about" in ('details', 'outline') or "waiting_course_changes"."about" ~ '^page:[0-9a-f-]{36}$'),
	CONSTRAINT "waiting_course_changes_outline_revision" CHECK (("waiting_course_changes"."about" = 'outline') = ("waiting_course_changes"."modules_revision" is not null)),
	CONSTRAINT "waiting_course_changes_via" CHECK ("waiting_course_changes"."via" in ('claude', 'chatgpt')),
	CONSTRAINT "waiting_course_changes_state" CHECK ("waiting_course_changes"."state" in ('waiting', 'applied', 'discarded')
        and ("waiting_course_changes"."state" = 'waiting') = ("waiting_course_changes"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "waiting_course_changes" ADD CONSTRAINT "waiting_course_changes_asked_by_users_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiting_course_changes" ADD CONSTRAINT "waiting_course_changes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waiting_course_changes" ADD CONSTRAINT "waiting_course_changes_course_organisation_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "waiting_course_changes_one_waits" ON "waiting_course_changes" USING btree ("course_id","about") WHERE "waiting_course_changes"."state" = 'waiting';--> statement-breakpoint
CREATE INDEX "waiting_course_changes_course" ON "waiting_course_changes" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "waiting_course_changes_asked_by" ON "waiting_course_changes" USING btree ("asked_by");--> statement-breakpoint
CREATE INDEX "waiting_course_changes_decided_by" ON "waiting_course_changes" USING btree ("decided_by");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
