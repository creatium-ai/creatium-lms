SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "hand_ins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organisation_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"format" text NOT NULL,
	"body" text NOT NULL,
	"handed_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" text,
	"comment" text,
	"score" integer,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	CONSTRAINT "hand_ins_attempt_number_unique" UNIQUE("attempt_id","number"),
	CONSTRAINT "hand_ins_number_positive" CHECK ("hand_ins"."number" >= 1),
	CONSTRAINT "hand_ins_format_known" CHECK ("hand_ins"."format" in ('text', 'link')),
	CONSTRAINT "hand_ins_body_length" CHECK (char_length("hand_ins"."body") between 1 and 5000),
	CONSTRAINT "hand_ins_decision_known" CHECK ("hand_ins"."decision" in ('accept', 'revise')),
	CONSTRAINT "hand_ins_comment_length" CHECK (char_length("hand_ins"."comment") between 1 and 5000),
	CONSTRAINT "hand_ins_score_in_range" CHECK ("hand_ins"."score" between 0 and 100),
	CONSTRAINT "hand_ins_review_is_whole" CHECK (("hand_ins"."decision" is null) = ("hand_ins"."reviewed_at" is null)
        and ("hand_ins"."decision" is not null
          or ("hand_ins"."comment" is null and "hand_ins"."score" is null and "hand_ins"."reviewed_by" is null))),
	CONSTRAINT "hand_ins_changes_are_said" CHECK ("hand_ins"."decision" is distinct from 'revise' or "hand_ins"."comment" is not null)
);
--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_kind_known";--> statement-breakpoint
ALTER TABLE "course_items" DROP CONSTRAINT "course_items_rule_fits_kind";--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "instructions" text;--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "hand_in_ways" text;--> statement-breakpoint
ALTER TABLE "hand_ins" ADD CONSTRAINT "hand_ins_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_ins" ADD CONSTRAINT "hand_ins_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hand_ins" ADD CONSTRAINT "hand_ins_attempt_organisation_fk" FOREIGN KEY ("attempt_id","organisation_id") REFERENCES "public"."attempts"("id","organisation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hand_ins_reviewed_by" ON "hand_ins" USING btree ("reviewed_by") WHERE "hand_ins"."reviewed_by" is not null;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_assignment_fits_kind" CHECK (("course_items"."instructions" is not null) = ("course_items"."kind" = 'assignment')
      and ("course_items"."hand_in_ways" is not null) = ("course_items"."kind" = 'assignment'));--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_instructions_length" CHECK (char_length("course_items"."instructions") between 1 and 5000);--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_hand_in_ways_known" CHECK ("course_items"."hand_in_ways" ~ '^(text|link|file)(,(text|link|file)){0,2}$');--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_kind_known" CHECK ("course_items"."kind" in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'session', 'questions', 'collection', 'assignment'));--> statement-breakpoint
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
    or (("course_items"."kind" in ('page', 'file') and "course_items"."completion_rule" = 'on_confirm'
      or "course_items"."kind" = 'file' and "course_items"."completion_rule" = 'on_open')
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'session' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'questions' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'collection' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null)
    or ("course_items"."kind" = 'assignment' and "course_items"."completion_rule" = 'on_result'
      and "course_items"."content_url" is null and "course_items"."duration_seconds" is null and "course_items"."completion_percent" is null));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
