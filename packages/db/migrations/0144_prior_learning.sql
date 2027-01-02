SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "prior_learning_files" (
	"prior_learning_id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prior_learning_files_type" CHECK ("prior_learning_files"."content_type" in ('application/pdf', 'image/png', 'image/jpeg')),
	CONSTRAINT "prior_learning_files_size" CHECK (octet_length("prior_learning_files"."bytes") between 1 and 5242880)
);
--> statement-breakpoint
CREATE TABLE "prior_learning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"issuer" text NOT NULL,
	"issued_on" date NOT NULL,
	"expires_on" date,
	"link" text,
	"state" text DEFAULT 'waiting' NOT NULL,
	"reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prior_learning_whose" UNIQUE("id","user_id","organisation_id"),
	CONSTRAINT "prior_learning_title" CHECK (char_length("prior_learning"."title") between 1 and 200),
	CONSTRAINT "prior_learning_issuer" CHECK (char_length("prior_learning"."issuer") between 1 and 200),
	CONSTRAINT "prior_learning_dates" CHECK ("prior_learning"."expires_on" >= "prior_learning"."issued_on"),
	CONSTRAINT "prior_learning_link" CHECK ("prior_learning"."link" like 'https://%'),
	CONSTRAINT "prior_learning_state" CHECK ("prior_learning"."state" in ('waiting', 'accepted', 'declined')),
	CONSTRAINT "prior_learning_reason" CHECK (char_length("prior_learning"."reason") between 1 and 500),
	CONSTRAINT "prior_learning_declined_with_reason" CHECK ("prior_learning"."state" <> 'declined' or "prior_learning"."reason" is not null),
	CONSTRAINT "prior_learning_reviewed" CHECK (("prior_learning"."state" = 'waiting') = ("prior_learning"."reviewed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "prior_learning_files" ADD CONSTRAINT "prior_learning_files_whose" FOREIGN KEY ("prior_learning_id","user_id","organisation_id") REFERENCES "public"."prior_learning"("id","user_id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prior_learning" ADD CONSTRAINT "prior_learning_person_company" FOREIGN KEY ("user_id","organisation_id") REFERENCES "public"."users"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prior_learning_files_organisation" ON "prior_learning_files" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "prior_learning_files_person" ON "prior_learning_files" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "prior_learning_person" ON "prior_learning" USING btree ("user_id","created_at");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
