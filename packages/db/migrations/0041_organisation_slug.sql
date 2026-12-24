ALTER TABLE "organisations" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "organisations" ADD CONSTRAINT "organisations_slug_unique" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "organisations" ADD CONSTRAINT "organisations_slug_format" CHECK (char_length("organisations"."slug") between 3 and 40
          and "organisations"."slug" collate "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');