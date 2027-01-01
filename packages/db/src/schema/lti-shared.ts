import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

const time = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A course that people open from another LMS, where this one is the LTI tool. The six columns about
 * the other LMS are empty until an admin has them, and until then nobody can come from there.
 */
export const ltiSharedCourses = pgTable(
  'lti_shared_courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    name: text('name').notNull(),
    issuer: text('issuer'),
    clientId: text('client_id'),
    deploymentId: text('deployment_id'),
    authenticationUrl: text('authentication_url'),
    tokenUrl: text('token_url'),
    jwksUrl: text('jwks_url'),
    /**
     * Our key for this one only. With one key for all, a company could fill in the client id of
     * another company and have us ask for a token in its name.
     */
    kid: uuid('kid').notNull(),
    publicJwk: jsonb('public_jwk').$type<Record<string, string>>().notNull(),
    /** AES-256-GCM under the install's key-encryption key; never in clear. */
    sealedPrivateKey: text('sealed_private_key').notNull(),
    sendScores: boolean('send_scores').notNull().default(false),
    removedAt: time('removed_at'),
    createdAt: time('created_at').notNull().defaultNow(),
    updatedAt: time('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique('lti_shared_courses_id_organisation_id_unique').on(t.id, t.organisationId),
    index('lti_shared_courses_org').on(t.organisationId, t.createdAt, t.id),
    index('lti_shared_courses_course').on(t.courseId),
    foreignKey({
      name: 'lti_shared_courses_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    check('lti_shared_courses_name_length', sql`char_length(${t.name}) between 1 and 200`),
    check('lti_shared_courses_sealed', sql`${t.sealedPrivateKey} ~ '^v1\\.'`),
    check(
      'lti_shared_courses_all_or_nothing',
      sql`num_nonnulls(${t.issuer}, ${t.clientId}, ${t.deploymentId}, ${t.authenticationUrl}, ${t.tokenUrl}, ${t.jwksUrl}) in (0, 6)`,
    ),
  ],
);

/**
 * The account a person from the other LMS got here. They are found again by the issuer and the id
 * they have there, and by nothing else: never by an email.
 */
export const ltiSharedPeople = pgTable(
  'lti_shared_people',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    sharedCourseId: uuid('shared_course_id').notNull(),
    userId: uuid('user_id').notNull(),
    issuer: text('issuer').notNull(),
    subject: text('subject').notNull(),
    /** Where a score goes. Kept only while the admin lets scores be sent. */
    lineItem: text('line_item'),
    /** What the last score that arrived was about, so the same is not sent again. */
    scoreSent: text('score_sent'),
    scoreFailures: integer('score_failures').notNull().default(0),
    /** Not before then: one server is sending, or the last try failed. */
    scoreAfter: time('score_after'),
    createdAt: time('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('lti_shared_people_subject').on(t.sharedCourseId, t.issuer, t.subject),
    uniqueIndex('lti_shared_people_user').on(t.userId),
    foreignKey({
      name: 'lti_shared_people_course_fk',
      columns: [t.sharedCourseId, t.organisationId],
      foreignColumns: [ltiSharedCourses.id, ltiSharedCourses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'lti_shared_people_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
  ],
);

/**
 * One way in: first a request to sign in that waits for its answer, then a session for the one
 * course. Only hashes of the secrets are kept, so a copy of the database opens nothing.
 */
export const ltiSharedVisits = pgTable(
  'lti_shared_visits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    sharedCourseId: uuid('shared_course_id').notNull(),
    userId: uuid('user_id'),
    stateHash: text('state_hash').notNull(),
    nonceHash: text('nonce_hash').notNull(),
    browserHash: text('browser_hash').notNull(),
    /** Set by the first answer, right or wrong, so that no second one counts. */
    answeredAt: time('answered_at'),
    tokenHash: text('token_hash'),
    expiresAt: time('expires_at').notNull(),
  },
  (t) => [
    uniqueIndex('lti_shared_visits_state').on(t.stateHash),
    uniqueIndex('lti_shared_visits_token').on(t.tokenHash),
    index('lti_shared_visits_expiry').on(t.sharedCourseId, t.expiresAt),
    index('lti_shared_visits_user').on(t.userId),
    foreignKey({
      name: 'lti_shared_visits_course_fk',
      columns: [t.sharedCourseId, t.organisationId],
      foreignColumns: [ltiSharedCourses.id, ltiSharedCourses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'lti_shared_visits_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check(
      'lti_shared_visits_session_has_person',
      sql`(${t.tokenHash} is null) = (${t.userId} is null)`,
    ),
  ],
);
