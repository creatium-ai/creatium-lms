import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea } from './brand.js';
import { users } from './people.js';

export const PRIOR_LEARNING_STATES = ['waiting', 'accepted', 'declined'] as const;
// Same list and limit as in @open-lms/contracts; a test in the API keeps them equal.
export const PRIOR_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export const PRIOR_FILE_BYTES = 5 * 1024 * 1024;

const at = (name: string) => timestamp(name, { withTimezone: true });
const since = (name: string) => at(name).notNull().defaultNow();

/**
 * A certificate a person brings from elsewhere, and what a reviewer said of it. It is apart from
 * enrollments, our own certificates and skill levels: nothing that counts those reads it.
 */
export const priorLearning = pgTable(
  'prior_learning',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    userId: uuid('user_id').notNull(),
    title: text('title').notNull(),
    issuer: text('issuer').notNull(),
    issuedOn: date('issued_on').notNull(),
    expiresOn: date('expires_on'),
    link: text('link'),
    state: text('state', { enum: PRIOR_LEARNING_STATES }).notNull().default('waiting'),
    reason: text('reason'),
    /** No key to the person: the decision stays when they are deleted. */
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: at('reviewed_at'),
    /** Goes up with every change: a review of an older one is refused. */
    revision: integer('revision').notNull().default(1),
    createdAt: since('created_at'),
    updatedAt: since('updated_at').$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for the key that ties a file to its own person and company.
    unique('prior_learning_whose').on(t.id, t.userId, t.organisationId),
    index('prior_learning_person').on(t.userId, t.createdAt),
    foreignKey({
      name: 'prior_learning_person_company',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check('prior_learning_title', sql`char_length(${t.title}) between 1 and 200`),
    check('prior_learning_issuer', sql`char_length(${t.issuer}) between 1 and 200`),
    check('prior_learning_dates', sql`${t.expiresOn} >= ${t.issuedOn}`),
    check('prior_learning_link', sql`${t.link} like 'https://%'`),
    check('prior_learning_state', sql`${t.state} in ('waiting', 'accepted', 'declined')`),
    check('prior_learning_reason', sql`char_length(${t.reason}) between 1 and 500`),
    check(
      'prior_learning_declined_with_reason',
      sql`${t.state} <> 'declined' or ${t.reason} is not null`,
    ),
    check('prior_learning_reviewed', sql`(${t.state} = 'waiting') = (${t.reviewedAt} is null)`),
  ],
);

/**
 * The file of one. Kept here and not in object storage, as captions and pictures are: it is small,
 * and it goes in the same moment as its person.
 */
export const priorLearningFiles = pgTable(
  'prior_learning_files',
  {
    priorLearningId: uuid('prior_learning_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    userId: uuid('user_id').notNull(),
    /** Learned from its bytes, never from its name or the sender. */
    contentType: text('content_type', { enum: PRIOR_FILE_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    createdAt: since('created_at'),
  },
  (t) => [
    foreignKey({
      name: 'prior_learning_files_whose',
      columns: [t.priorLearningId, t.userId, t.organisationId],
      foreignColumns: [priorLearning.id, priorLearning.userId, priorLearning.organisationId],
    }).onDelete('cascade'),
    index('prior_learning_files_organisation').on(t.organisationId),
    index('prior_learning_files_person').on(t.userId),
    check(
      'prior_learning_files_type',
      sql`${t.contentType} in ('application/pdf', 'image/png', 'image/jpeg')`,
    ),
    check(
      'prior_learning_files_size',
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(PRIOR_FILE_BYTES))}`,
    ),
  ],
);
