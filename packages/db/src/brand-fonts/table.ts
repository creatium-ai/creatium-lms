import { sql } from 'drizzle-orm';
import { check, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea } from '../schema/brand.js';
import { organisations } from '../schema/organisations.js';

export const FONT_TYPES = ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'] as const;
export const FONT_LIMIT = 2 * 1024 * 1024;

/** Eight numbered positions per company. No client-supplied path or original filename. */
export const brandFonts = pgTable(
  'brand_fonts',
  {
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    slot: smallint('slot').notNull(),
    version: uuid('version').notNull().defaultRandom(),
    contentType: text('content_type', { enum: FONT_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organisationId, t.slot] }),
    check('brand_fonts_slot', sql`${t.slot} between 1 and 8`),
    check(
      'brand_fonts_type',
      sql`${t.contentType} in ('font/woff2', 'font/woff', 'font/ttf', 'font/otf')`,
    ),
    check('brand_fonts_size', sql`octet_length(${t.bytes}) between 1 and 2097152`),
  ],
);
