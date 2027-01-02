SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "community_courses" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"enabled" boolean NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "community_posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid,
	"parent_id" uuid,
	"author_id" uuid,
	"title" text,
	"body" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"pinned_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_posts_company" UNIQUE("id","organisation_id"),
	CONSTRAINT "community_posts_title_length" CHECK (char_length("community_posts"."title") between 1 and 120),
	CONSTRAINT "community_posts_body_length" CHECK (char_length("community_posts"."body") between 1 and 5000),
	CONSTRAINT "community_posts_version" CHECK ("community_posts"."version" >= 1),
	CONSTRAINT "community_posts_deleted" CHECK (("community_posts"."deleted_at" is null) = ("community_posts"."body" is not null)),
	CONSTRAINT "community_posts_kind" CHECK (("community_posts"."title" is not null) = ("community_posts"."parent_id" is null and "community_posts"."deleted_at" is null)
        and ("community_posts"."parent_id" is null or ("community_posts"."closed_at" is null and "community_posts"."pinned_at" is null)))
);
--> statement-breakpoint
CREATE TABLE "community_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"reporter_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kept_title" text,
	"kept_body" text,
	"kept_author_id" uuid,
	"kept_with_post" boolean,
	CONSTRAINT "community_reports_once" UNIQUE("post_id","reporter_id"),
	CONSTRAINT "community_reports_kept" CHECK (("community_reports"."kept_body" is null) = ("community_reports"."kept_with_post" is null)
        and ("community_reports"."kept_body" is not null or ("community_reports"."kept_title" is null and "community_reports"."kept_author_id" is null)))
);
--> statement-breakpoint
CREATE TABLE "community_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "community_post_id" uuid;--> statement-breakpoint
ALTER TABLE "community_courses" ADD CONSTRAINT "community_courses_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_courses" ADD CONSTRAINT "community_courses_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_course" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_parent" FOREIGN KEY ("parent_id","organisation_id") REFERENCES "public"."community_posts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_author" FOREIGN KEY ("author_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE set null ("author_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_post" FOREIGN KEY ("post_id","organisation_id") REFERENCES "public"."community_posts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_reporter" FOREIGN KEY ("reporter_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_reports" ADD CONSTRAINT "community_reports_kept_author" FOREIGN KEY ("kept_author_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_settings" ADD CONSTRAINT "community_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_courses_of_company" ON "community_courses" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "community_posts_list" ON "community_posts" USING btree ("organisation_id","course_id","last_activity_at","id") WHERE "community_posts"."parent_id" is null and "community_posts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "community_posts_replies" ON "community_posts" USING btree ("parent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "community_posts_author" ON "community_posts" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "community_posts_course" ON "community_posts" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "community_reports_of_reporter" ON "community_reports" USING btree ("reporter_id","created_at");--> statement-breakpoint
CREATE INDEX "community_reports_of_writer" ON "community_reports" USING btree ("kept_author_id");--> statement-breakpoint
CREATE INDEX "community_reports_of_company" ON "community_reports" USING btree ("organisation_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_community_company_fk" FOREIGN KEY ("community_post_id","organisation_id") REFERENCES "public"."community_posts"("id","organisation_id") ON DELETE cascade ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_community" ON "notifications" USING btree ("community_post_id") WHERE "notifications"."community_post_id" is not null;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
