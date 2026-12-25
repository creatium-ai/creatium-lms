ALTER TABLE "connector_apps" ALTER COLUMN "client_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_apps" ALTER COLUMN "sealed_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_apps" ALTER COLUMN "sealed_with" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_connections" ADD COLUMN "ready_made_client_id" text;--> statement-breakpoint
ALTER TABLE "connector_connections" ADD COLUMN "app_missing_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connector_sign_ins" ADD COLUMN "ready_made_client_id" text;--> statement-breakpoint
ALTER TABLE "connector_apps" ADD CONSTRAINT "connector_apps_own_or_ready_made" CHECK (num_nulls("connector_apps"."client_id", "connector_apps"."sealed_key", "connector_apps"."sealed_with") in (0, 3));