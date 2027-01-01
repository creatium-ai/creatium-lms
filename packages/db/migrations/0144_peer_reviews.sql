SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "peer_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"hand_in_id" uuid NOT NULL,
	"reviewer_attempt_id" uuid,
	"given_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answers" jsonb,
	"sent_at" timestamp with time zone,
	"taken_away_at" timestamp with time zone,
	"taken_away_by" uuid,
	CONSTRAINT "peer_reviews_hand_in_reviewer_unique" UNIQUE("hand_in_id","reviewer_attempt_id"),
	CONSTRAINT "peer_reviews_sent_is_whole" CHECK (("peer_reviews"."answers" is null) = ("peer_reviews"."sent_at" is null)
        and ("peer_reviews"."answers" is null or jsonb_array_length("peer_reviews"."answers") between 1 and 10))
);
--> statement-breakpoint
ALTER TABLE "course_items" ADD COLUMN "peer_review" jsonb;--> statement-breakpoint
ALTER TABLE "hand_ins" ADD COLUMN "peers_done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hand_ins" ADD COLUMN "peer_score" integer;--> statement-breakpoint
ALTER TABLE "peer_reviews" ADD CONSTRAINT "peer_reviews_organisation_id_organisations_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_reviews" ADD CONSTRAINT "peer_reviews_hand_in_id_hand_ins_id_fk" FOREIGN KEY ("hand_in_id") REFERENCES "public"."hand_ins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_reviews" ADD CONSTRAINT "peer_reviews_reviewer_attempt_id_attempts_id_fk" FOREIGN KEY ("reviewer_attempt_id") REFERENCES "public"."attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_reviews" ADD CONSTRAINT "peer_reviews_taken_away_by_users_id_fk" FOREIGN KEY ("taken_away_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "peer_reviews_reviewer" ON "peer_reviews" USING btree ("reviewer_attempt_id");--> statement-breakpoint
CREATE INDEX "peer_reviews_organisation" ON "peer_reviews" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "peer_reviews_taken_away_by" ON "peer_reviews" USING btree ("taken_away_by") WHERE "peer_reviews"."taken_away_by" is not null;--> statement-breakpoint
ALTER TABLE "course_items" ADD CONSTRAINT "course_items_peer_review_fits_kind" CHECK ("course_items"."peer_review" is null or "course_items"."kind" = 'assignment');--> statement-breakpoint
ALTER TABLE "hand_ins" ADD CONSTRAINT "hand_ins_peer_score_in_range" CHECK ("hand_ins"."peer_score" between 0 and 100);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
