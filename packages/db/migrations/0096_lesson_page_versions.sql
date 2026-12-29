SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "lesson_page_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"page_id" uuid NOT NULL,
	"author_id" uuid,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kept_at" timestamp with time zone,
	"doc" jsonb,
	"picture_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	CONSTRAINT "lesson_page_versions_kept" CHECK (("lesson_page_versions"."kept_at" is null) = ("lesson_page_versions"."doc" is null)),
	CONSTRAINT "lesson_page_versions_size" CHECK (jsonb_typeof("lesson_page_versions"."doc") = 'object'
        and octet_length("lesson_page_versions"."doc"::text) <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "lesson_page_versions" ADD CONSTRAINT "lesson_page_versions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_page_versions" ADD CONSTRAINT "lesson_page_versions_page_fk" FOREIGN KEY ("page_id","organisation_id") REFERENCES "public"."lesson_pages"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_page_versions_current" ON "lesson_page_versions" USING btree ("page_id") WHERE "lesson_page_versions"."kept_at" is null;--> statement-breakpoint
CREATE INDEX "lesson_page_versions_page" ON "lesson_page_versions" USING btree ("page_id","written_at","id");--> statement-breakpoint
CREATE INDEX "lesson_page_versions_author" ON "lesson_page_versions" USING btree ("author_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
