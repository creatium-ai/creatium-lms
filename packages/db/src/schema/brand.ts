import { sql } from 'drizzle-orm';
import { check, customType, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

// A driver may answer plain bytes; callers count on a Buffer.
export const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.from(value),
});

// Same lists and limit as in @open-lms/contracts; a test in the API keeps them equal.
export const PICTURE_CONTENT_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export const PICTURE_BYTES = 600 * 1024;

const organisation = () =>
  uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' });
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

const picture = () => ({
  organisationId: organisation(),
  version: uuid('version').notNull().defaultRandom(),
  contentType: text('content_type', { enum: PICTURE_CONTENT_TYPES }).notNull(),
  bytes: bytea('bytes').notNull(),
  updatedAt: updatedAt(),
});

/**
 * Kept here and not in object storage: a picture is one small file, and an install may have no
 * storage.
 */
const pictureTable = <Name extends string>(name: Name) =>
  pgTable(name, picture(), (t) => [
    check(
      `${name}_content_type_known`,
      sql`${t.contentType} in ('image/webp', 'image/jpeg', 'image/png')`,
    ),
    check(
      `${name}_size`,
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(PICTURE_BYTES))}`,
    ),
  ]);

/** The picture behind an organisation's learner screens. No row means the theme's own picture. */
export const learnerBackgrounds = pictureTable('learner_backgrounds');

/** The organisation's logo. No row means its name is written out. */
export const brandLogos = pictureTable('brand_logos');
export const brandIcons = pictureTable('brand_icons');

/** The picture on the company's own sign-in page. No row means the standard photo. */
export const signInPictures = pictureTable('sign_in_pictures');

/** The picture on the banner of the admin home page. No row means the standard photo. */
export const adminHomePictures = pictureTable('admin_home_pictures');

/** The organisation's colors. No row means the standard look. */
export const brandLooks = pgTable(
  'brand_looks',
  {
    organisationId: organisation(),
    mainColor: text('main_color').notNull(),
    accentColor: text('accent_color').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'brand_looks_colors',
      sql`${t.mainColor} ~ '^#[0-9A-F]{6}$' and ${t.accentColor} ~ '^#[0-9A-F]{6}$'`,
    ),
  ],
);
