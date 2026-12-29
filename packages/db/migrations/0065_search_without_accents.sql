-- Built under a new name first by hand: dropping first would keep readers of "users" out meanwhile.
CREATE INDEX "users_search_new" ON "users" USING gin ((translate(regexp_replace(normalize("display_name", NFD), '[\u0300-\u036f]', '', 'g'), 'øØłŁđĐı', 'oOlLdDi')) gin_trgm_ops,(translate(regexp_replace(normalize("email", NFD), '[\u0300-\u036f]', '', 'g'), 'øØłŁđĐı', 'oOlLdDi')) gin_trgm_ops);--> statement-breakpoint
DROP INDEX "users_search";--> statement-breakpoint
ALTER INDEX "users_search_new" RENAME TO "users_search";--> statement-breakpoint
-- The values Postgres keeps are now those of the index, so they need the target of 0032 there.
ALTER INDEX "users_search" ALTER COLUMN 1 SET STATISTICS 1000;--> statement-breakpoint
ALTER INDEX "users_search" ALTER COLUMN 2 SET STATISTICS 1000;--> statement-breakpoint
-- Not on a new install, for the reason in 0032.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "users") THEN
    ANALYZE "users";
  END IF;
END $$;
