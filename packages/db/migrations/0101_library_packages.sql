SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_kind_known";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_package_owner_unique" UNIQUE("id","organisation_id","kind");--> statement-breakpoint
ALTER TABLE "scorm_packages" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cmi5_packages" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD COLUMN "library_item_id" uuid;--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD COLUMN "library_kind" text;--> statement-breakpoint
ALTER TABLE "cmi5_packages" ADD COLUMN "library_item_id" uuid;--> statement-breakpoint
ALTER TABLE "cmi5_packages" ADD COLUMN "library_kind" text;--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD CONSTRAINT "scorm_packages_library_owner_fk" FOREIGN KEY ("library_item_id","organisation_id","library_kind") REFERENCES "public"."library_items"("id","organisation_id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cmi5_packages" ADD CONSTRAINT "cmi5_packages_library_owner_fk" FOREIGN KEY ("library_item_id","organisation_id","library_kind") REFERENCES "public"."library_items"("id","organisation_id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scorm_packages_library_entry" ON "scorm_packages" USING btree ("library_item_id","version") WHERE "scorm_packages"."library_item_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cmi5_packages_library_entry" ON "cmi5_packages" USING btree ("library_item_id","version") WHERE "cmi5_packages"."library_item_id" is not null;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_kind_known" CHECK ("library_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'page', 'file', 'lti', 'scorm', 'cmi5'));--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD CONSTRAINT "scorm_packages_one_owner" CHECK (("scorm_packages"."course_id" is null) <> ("scorm_packages"."library_item_id" is null)
      and ("scorm_packages"."library_item_id" is null or "scorm_packages"."item_id" is null));--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD CONSTRAINT "scorm_packages_library_kind" CHECK ("scorm_packages"."library_kind" is not distinct from
      (case when "scorm_packages"."library_item_id" is not null then 'scorm' end));--> statement-breakpoint
ALTER TABLE "cmi5_packages" ADD CONSTRAINT "cmi5_packages_one_owner" CHECK (("cmi5_packages"."course_id" is null) <> ("cmi5_packages"."library_item_id" is null)
      and ("cmi5_packages"."library_item_id" is null or "cmi5_packages"."item_id" is null));--> statement-breakpoint
ALTER TABLE "cmi5_packages" ADD CONSTRAINT "cmi5_packages_library_kind" CHECK ("cmi5_packages"."library_kind" is not distinct from
      (case when "cmi5_packages"."library_item_id" is not null then 'cmi5' end));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
