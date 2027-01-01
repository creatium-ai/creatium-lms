SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "course_backup_settings" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"every" text NOT NULL,
	"keep" integer NOT NULL,
	"round_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_backup_settings_every" CHECK ("course_backup_settings"."every" in ('weekly', 'monthly')),
	CONSTRAINT "course_backup_settings_keep" CHECK ("course_backup_settings"."keep" between 1 and 12)
);
--> statement-breakpoint
CREATE TABLE "course_backups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"title" text NOT NULL,
	"storage_key" text NOT NULL,
	"byte_size" bigint DEFAULT 0 NOT NULL,
	"digest" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	CONSTRAINT "course_backups_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "course_backups_storage_key_own" CHECK ("course_backups"."storage_key" = 'course-backups/' || "course_backups"."organisation_id"::text || '/' || "course_backups"."id"::text),
	CONSTRAINT "course_backups_byte_size" CHECK ("course_backups"."byte_size" >= 0),
	CONSTRAINT "course_backups_ready_is_known" CHECK ("course_backups"."ready_at" is null or ("course_backups"."digest" is not null and "course_backups"."byte_size" > 0))
);
--> statement-breakpoint
CREATE TABLE "course_backup_checks" (
	"course_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" text NOT NULL,
	CONSTRAINT "course_backup_checks_outcome" CHECK ("course_backup_checks"."outcome" in ('making', 'made', 'too_large', 'no_room', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "course_backup_settings" ADD CONSTRAINT "course_backup_settings_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_backups" ADD CONSTRAINT "course_backups_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_backup_checks" ADD CONSTRAINT "course_backup_checks_course_fk" FOREIGN KEY ("course_id","organisation_id") REFERENCES "public"."courses"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_backups_list" ON "course_backups" USING btree ("organisation_id","created_at","id");--> statement-breakpoint
CREATE INDEX "course_backups_course" ON "course_backups" USING btree ("organisation_id","course_id","created_at");--> statement-breakpoint
CREATE INDEX "course_backup_checks_organisation" ON "course_backup_checks" USING btree ("organisation_id");
