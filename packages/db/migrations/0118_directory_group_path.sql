SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "directory_groups_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "directory_path" text;--> statement-breakpoint
CREATE UNIQUE INDEX "groups_org_directory_path" ON "groups" USING btree ("organisation_id","directory_path") WHERE "groups"."directory_path" is not null;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_directory_path" CHECK ("groups"."directory_path" is null or ("groups"."source" = 'manual' and
        char_length("groups"."directory_path") between 2 and 512 and "groups"."directory_path" like '/%'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
