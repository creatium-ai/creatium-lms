import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

/** Why the last sync did not finish. After the first two, whoever connected has to connect again.
 * A key that cannot be opened is tried again too, because the install key may come back. */
export const CONNECTOR_PROBLEMS = [
  'key_refused',
  'missing_access',
  'key_unreadable',
  'app_refused',
  'unavailable',
] as const;
// Same list as RECORD_KINDS in @open-lms/connectors; the API's types keep them equal.
export const CONNECTOR_RECORD_KINDS = ['account', 'deal', 'doc', 'ticket', 'meeting'] as const;

const oneOf = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '));

/**
 * A connection to one provider: the whole organisation's, or one person's own. Disconnecting deletes the row and its records.
 */
export const connectorConnections = pgTable(
  'connector_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** Whose own account it is. Null for a connection an admin made for the organisation. */
    userId: uuid('user_id'),
    provider: text('provider').notNull(),
    /** The provider's key or token, encrypted by the API. The database never holds what opens it. */
    sealedKey: text('sealed_key').notNull(),
    /** Which install key sealed it, so that key can be changed. */
    sealedWith: text('sealed_with').notNull(),
    problem: text('problem', { enum: CONNECTOR_PROBLEMS }),
    connectedAt: timestamp('connected_at', { withTimezone: true }).notNull().defaultNow(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    /** When a server may next pick it up. While a sync runs, when that sync is given up on. */
    nextSyncAt: timestamp('next_sync_at', { withTimezone: true }).defaultNow(),
    /** The running sync. Only the sync that holds it may save. */
    syncClaim: uuid('sync_claim'),
    /** The person's yes or no to coaches using what is read. Null when they were never asked. */
    coachesMayUse: boolean('coaches_may_use'),
    /**
     * The client id of the ready-made app it was made through, whose token works with no other app.
     * Null when it was the organisation's own.
     */
    readyMadeClientId: text('ready_made_client_id'),
    /** Since when the server has no ready-made app for it. Null while it has one. */
    appMissingSince: timestamp('app_missing_since', { withTimezone: true }),
  },
  (t) => [
    unique('connector_connections_one_each')
      .on(t.organisationId, t.provider, t.userId)
      .nullsNotDistinct(),
    foreignKey({
      name: 'connector_connections_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    unique('connector_connections_id_org').on(t.id, t.organisationId),
    index('connector_connections_next_sync').on(t.nextSyncAt),
    check('connector_connections_provider_name', sql`${t.provider} ~ '^[a-z][a-z0-9_]{0,63}$'`),
    check(
      'connector_connections_problem_known',
      sql`${t.problem} in (${oneOf(CONNECTOR_PROBLEMS)})`,
    ),
  ],
);

/**
 * The key of an own connection that ended because the person was deactivated or removed, until its
 * provider was asked to forget it. Kept apart from the connections, so nothing reads with it and
 * the person can connect again meanwhile.
 */
export const endedConnectorKeys = pgTable(
  'ended_connector_keys',
  {
    /** The id the connection had. */
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    userId: uuid('user_id').notNull(),
    provider: text('provider').notNull(),
    sealedKey: text('sealed_key').notNull(),
    sealedWith: text('sealed_with').notNull(),
    readyMadeClientId: text('ready_made_client_id'),
    /** When a server may next take it. While one has it, when its turn is over. */
    nextTryAt: timestamp('next_try_at', { withTimezone: true }).notNull().defaultNow(),
    /** How often a server took it. */
    tries: integer('tries').notNull().default(0),
  },
  (t) => [
    foreignKey({
      name: 'ended_connector_keys_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
  ],
);

/** The title, link and readers of one record at the source. There is no column for its content. */
export const connectorRecords = pgTable(
  'connector_records',
  {
    connectionId: uuid('connection_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    kind: text('kind', { enum: CONNECTOR_RECORD_KINDS }).notNull(),
    externalId: text('external_id').notNull(),
    title: text('title').notNull(),
    url: text('url'),
    /** Its place in the read it came from. Every connector reads the latest first. */
    position: integer('position').notNull().default(0),
    allowedPrincipals: text('allowed_principals').array().notNull(),
  },
  (t) => [
    primaryKey({
      name: 'connector_records_pk',
      columns: [t.connectionId, t.kind, t.externalId],
    }),
    foreignKey({
      name: 'connector_records_connection_fk',
      columns: [t.connectionId, t.organisationId],
      foreignColumns: [connectorConnections.id, connectorConnections.organisationId],
    }).onDelete('cascade'),
    index('connector_records_readers').using('gin', t.allowedPrincipals),
    check('connector_records_kind_known', sql`${t.kind} in (${oneOf(CONNECTOR_RECORD_KINDS)})`),
    check('connector_records_have_readers', sql`cardinality(${t.allowedPrincipals}) > 0`),
  ],
);

/**
 * The app an organisation uses at a provider. Having one is what lets its people connect. The three
 * details are of an app it registered itself. Without them it uses the ready-made one of whoever
 * runs the server, whose details are in the server's settings and never here.
 */
export const connectorApps = pgTable(
  'connector_apps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    clientId: text('client_id'),
    sealedKey: text('sealed_key'),
    sealedWith: text('sealed_with'),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('connector_apps_org_provider').on(t.organisationId, t.provider),
    check('connector_apps_provider_name', sql`${t.provider} ~ '^[a-z][a-z0-9_]{0,63}$'`),
    check(
      'connector_apps_own_or_ready_made',
      sql`num_nulls(${t.clientId}, ${t.sealedKey}, ${t.sealedWith}) in (0, 3)`,
    ),
  ],
);

/** A person on their way to a provider and back. The latest try replaces the one before. */
export const connectorSignIns = pgTable(
  'connector_sign_ins',
  {
    organisationId: uuid('organisation_id').notNull(),
    userId: uuid('user_id').notNull(),
    provider: text('provider').notNull(),
    /** SHA-256 of the state the browser carries, so the table cannot be used to finish one. */
    stateHash: text('state_hash').notNull(),
    /** The PKCE verifier, encrypted. */
    sealedKey: text('sealed_key').notNull(),
    sealedWith: text('sealed_with').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** They pressed Connect beside the line that says coaches may use what is read. */
    coachesMayUse: boolean('coaches_may_use').notNull().default(false),
    /** The ready-made app they left through. Null for the organisation's own. */
    readyMadeClientId: text('ready_made_client_id'),
  },
  (t) => [
    primaryKey({ name: 'connector_sign_ins_pk', columns: [t.userId, t.provider] }),
    foreignKey({
      name: 'connector_sign_ins_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    check('connector_sign_ins_state_sha256', sql`${t.stateHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
