SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "muted_notices" (
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"notice" text NOT NULL,
	"channel" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "muted_notices_pk" PRIMARY KEY("organisation_id","user_id","notice","channel")
);
--> statement-breakpoint
ALTER TABLE "muted_notices" ADD CONSTRAINT "muted_notices_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "muted_notices" ADD CONSTRAINT "muted_notices_user_organisation_fk" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
