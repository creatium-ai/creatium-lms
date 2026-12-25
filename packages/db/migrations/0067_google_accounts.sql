CREATE TABLE "google_accounts" (
	"google_id" text PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_accounts_subject_unique" UNIQUE("subject")
);
