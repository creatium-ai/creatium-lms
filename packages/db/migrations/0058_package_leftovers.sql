CREATE TABLE "package_leftovers" (
	"storage_prefix" text PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "package_leftovers" ADD CONSTRAINT "package_leftovers_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "package_leftovers_organisation" ON "package_leftovers" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "package_leftovers_removed" ON "package_leftovers" USING btree ("removed_at");--> statement-breakpoint
-- Written by hand from here on: drizzle-kit does not generate functions or triggers.
CREATE FUNCTION "package_leftovers_keep"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	-- Nothing to do when the whole company goes: its row is gone by now.
	INSERT INTO "package_leftovers" ("storage_prefix", "organisation_id")
	SELECT OLD."storage_prefix", "id" FROM "organisations" WHERE "id" = OLD."organisation_id"
	ON CONFLICT ("storage_prefix") DO NOTHING;
	RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "scorm_packages_leftovers" AFTER DELETE ON "scorm_packages" FOR EACH ROW EXECUTE FUNCTION "package_leftovers_keep"();--> statement-breakpoint
CREATE TRIGGER "cmi5_packages_leftovers" AFTER DELETE ON "cmi5_packages" FOR EACH ROW EXECUTE FUNCTION "package_leftovers_keep"();
