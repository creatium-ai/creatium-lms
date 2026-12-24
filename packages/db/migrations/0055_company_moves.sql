CREATE TABLE "company_moves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"started_by" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"code_expires_at" timestamp with time zone NOT NULL,
	"key_hash" text,
	"connected_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"canceled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_moves_code_hash_unique" UNIQUE("code_hash"),
	CONSTRAINT "company_moves_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "company_moves_key_with_connection" CHECK (("company_moves"."key_hash" is null) = ("company_moves"."connected_at" is null)),
	CONSTRAINT "company_moves_connected_before_paused" CHECK ("company_moves"."paused_at" is null or "company_moves"."connected_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "company_moves" ADD CONSTRAINT "company_moves_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_moves" ADD CONSTRAINT "company_moves_started_by_organisation_fk" FOREIGN KEY ("started_by","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_moves_one_at_a_time" ON "company_moves" USING btree ("organisation_id") WHERE "company_moves"."canceled_at" is null;--> statement-breakpoint
CREATE INDEX "company_moves_started_by" ON "company_moves" USING btree ("started_by");