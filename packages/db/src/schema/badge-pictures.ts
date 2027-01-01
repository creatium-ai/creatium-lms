import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { badges } from './badges.js';
import { bytea } from './brand.js';

// Same list and limit as in @open-lms/contracts.
export const BADGE_PICTURE_TYPES = ['image/png', 'image/jpeg'] as const;
export const BADGE_PICTURE_BYTES = 192 * 1024;

/**
 * The picture a company uploaded for a badge. No row: the badge is drawn in its plain shape. Kept
 * here and not in object storage for the reason a brand picture is.
 */
export const badgePictures = pgTable(
  'badge_pictures',
  {
    badgeId: uuid('badge_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    /** New each time the picture changes, and the way to ask for it. */
    version: uuid('version').notNull(),
    contentType: text('content_type', { enum: BADGE_PICTURE_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'badge_pictures_badge',
      columns: [t.badgeId, t.organisationId],
      foreignColumns: [badges.id, badges.organisationId],
    }).onDelete('cascade'),
    index('badge_pictures_of_company').on(t.organisationId, t.version),
    check('badge_pictures_type', sql`${t.contentType} in ('image/png', 'image/jpeg')`),
    check(
      'badge_pictures_size',
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(BADGE_PICTURE_BYTES))}`,
    ),
  ],
);
