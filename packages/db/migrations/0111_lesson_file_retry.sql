SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "lesson_files" ADD COLUMN "upload_attempt_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_files" ADD CONSTRAINT "lesson_files_upload_attempt_id_unique" UNIQUE("upload_attempt_id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
