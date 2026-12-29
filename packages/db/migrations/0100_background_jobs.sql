SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "background_jobs" (
	"name" text PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"heartbeat_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"outcome" text NOT NULL,
	"failures" integer NOT NULL,
	"error_code" text,
	"last_success" timestamp with time zone,
	"retry_run_id" uuid
);
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
