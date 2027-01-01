SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "hand_in_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"hand_in_id" uuid,
	"name" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hand_in_files_name_length" CHECK (char_length("hand_in_files"."name") between 1 and 255),
	CONSTRAINT "hand_in_files_content_type_known" CHECK ("hand_in_files"."content_type" in ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/png', 'image/jpeg')),
	CONSTRAINT "hand_in_files_size" CHECK (octet_length("hand_in_files"."bytes") between 1 and 5242880)
);
--> statement-breakpoint
ALTER TABLE "hand_ins" ADD CONSTRAINT "hand_ins_id_attempt_unique" UNIQUE("id","attempt_id");--> statement-breakpoint
ALTER TABLE "hand_in_files" ADD CONSTRAINT "hand_in_files_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_in_files" ADD CONSTRAINT "hand_in_files_hand_in_attempt_fk" FOREIGN KEY ("hand_in_id","attempt_id") REFERENCES "public"."hand_ins"("id","attempt_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hand_in_files_attempt_hand_in" ON "hand_in_files" USING btree ("attempt_id","hand_in_id");--> statement-breakpoint
CREATE INDEX "hand_in_files_organisation" ON "hand_in_files" USING btree ("organisation_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
