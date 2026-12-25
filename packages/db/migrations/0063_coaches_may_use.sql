ALTER TABLE "connector_connections" ADD COLUMN "coaches_may_use" boolean;--> statement-breakpoint
ALTER TABLE "connector_sign_ins" ADD COLUMN "coaches_may_use" boolean DEFAULT false NOT NULL;