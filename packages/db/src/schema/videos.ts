import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { videos } from './courses.js';
import { organisations } from './organisations.js';

/** A learner's right to load one file for a while. Only a hash of the token is kept. */
export const videoPlaybackGrants = pgTable(
  'video_playback_grants',
  {
    tokenHash: text('token_hash').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    videoId: uuid('video_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('video_playback_grants_expires').on(t.expiresAt),
    foreignKey({
      name: 'video_playback_grants_attempt_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'video_playback_grants_video_fk',
      columns: [t.videoId, t.organisationId],
      foreignColumns: [videos.id, videos.organisationId],
    }).onDelete('cascade'),
    check('video_playback_grants_hash_hex', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/** In bytes. What was uploaded has at most half of it; writing it anew can make it longer. */
export const MAX_STORED_CAPTIONS = 2 * 1024 * 1024;

/**
 * What is said in an uploaded video, one row for each language. Kept here and not in object
 * storage: it is small, and goes wherever the row of its video goes.
 */
export const videoCaptions = pgTable(
  'video_captions',
  {
    videoId: uuid('video_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    language: text('language').notNull(),
    /** WebVTT that the API wrote itself, from the cues of the file someone uploaded. */
    vtt: text('vtt').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'video_captions_pk', columns: [t.videoId, t.language] }),
    foreignKey({
      name: 'video_captions_video_organisation_fk',
      columns: [t.videoId, t.organisationId],
      foreignColumns: [videos.id, videos.organisationId],
    }).onDelete('cascade'),
    index('video_captions_organisation').on(t.organisationId),
    check('video_captions_language_code', sql`${t.language} ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'`),
    check(
      'video_captions_size',
      sql`octet_length(${t.vtt}) between 1 and ${sql.raw(String(MAX_STORED_CAPTIONS))}`,
    ),
  ],
);
