-- The new table points at organisations and users. Reads and changes of those queue behind this one
-- while it waits, so it gives up after five seconds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "creatium_keys" (
	"organisation_id" uuid PRIMARY KEY NOT NULL,
	"sealed_key" text NOT NULL,
	"sealed_with" text NOT NULL,
	"last_four" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_by" uuid,
	CONSTRAINT "creatium_keys_last_four" CHECK (length("creatium_keys"."last_four") = 4)
);
--> statement-breakpoint
ALTER TABLE "creatium_keys" ADD CONSTRAINT "creatium_keys_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creatium_keys" ADD CONSTRAINT "creatium_keys_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
