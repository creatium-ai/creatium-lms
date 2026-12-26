-- Reads of courses queue behind this change while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courses_deleted" ON "courses" USING btree ("deleted_at") WHERE "courses"."deleted_at" is not null;--> statement-breakpoint
CREATE INDEX "courses_deleted_by" ON "courses" USING btree ("deleted_by") WHERE "courses"."deleted_by" is not null;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_deleted_is_draft" CHECK ("courses"."deleted_at" is null or not "courses"."published");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
