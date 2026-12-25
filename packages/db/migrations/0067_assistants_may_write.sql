ALTER TABLE "mcp_settings" ADD COLUMN "write" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "via" text;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_via" CHECK ("audit_events"."via" in ('claude', 'chatgpt'));