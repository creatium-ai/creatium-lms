SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "question_tries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"questions" jsonb NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pass_percent" integer NOT NULL,
	"score" integer,
	"passed" boolean,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "question_tries_attempt_number_unique" UNIQUE("attempt_id","number"),
	CONSTRAINT "question_tries_number_positive" CHECK ("question_tries"."number" >= 1),
	CONSTRAINT "question_tries_answers_fit" CHECK (jsonb_array_length("question_tries"."questions") between 1 and 50
        and jsonb_array_length("question_tries"."answers") <= jsonb_array_length("question_tries"."questions")),
	CONSTRAINT "question_tries_pass_in_range" CHECK ("question_tries"."pass_percent" between 1 and 100),
	CONSTRAINT "question_tries_score_in_range" CHECK ("question_tries"."score" between 0 and 100),
	CONSTRAINT "question_tries_result_is_whole" CHECK (("question_tries"."finished_at" is null) = ("question_tries"."score" is null)
        and ("question_tries"."finished_at" is null) = ("question_tries"."passed" is null))
);
--> statement-breakpoint
ALTER TABLE "question_tries" ADD CONSTRAINT "question_tries_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_tries" ADD CONSTRAINT "question_tries_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "question_set" jsonb;--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'session', 'questions'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_rule_fits_kind" CHECK (("course_items"."kind" = 'link' and "course_items"."completion_rule" in ('on_open', 'on_confirm')
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'video' and "course_items"."completion_rule" = 'watched_share'
      and ("course_items"."content_url" is null or "course_items"."video_id" is null)
      and ("course_items"."content_url" is not null or "course_items"."video_id" is not null or "course_items"."removed_at" is not null) and "course_items"."completion_percent" is not null and "course_items"."completion_percent" between 1 and 100)
    or ("course_items"."kind" in ('coach', 'roleplay') and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is not null and "course_items"."content_url" !~ '[?#]'
      and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or (("course_items"."kind" in ('scorm', 'cmi5') and "course_items"."completion_rule" = 'content_reports'
        or "course_items"."kind" = 'scorm' and "course_items"."completion_rule" = 'on_open')
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'lti' and "course_items"."completion_rule" = 'tool_reports'
      and "course_items"."content_url" is not null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" in ('page', 'file') and "course_items"."completion_rule" = 'on_confirm'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'session' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'questions' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_questions_fit_kind" CHECK (("course_items"."question_set" is not null) = ("course_items"."kind" = 'questions'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
