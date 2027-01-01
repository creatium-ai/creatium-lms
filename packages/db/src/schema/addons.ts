import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { type WebhookEventName } from '../audit-webhooks.js';
import { ltiTools, type LtiField, type LtiRoster } from './lti-tools.js';

/** What an add-on may be told and may read, or what its file asks for. */
export interface AddonAccessRow {
  fields: LtiField[];
  roster: LtiRoster;
  events: WebhookEventName[];
}

/**
 * The outside tools that came from a file. What one may do is on the tool and its webhook; here is
 * who makes it, and what its file asked for, to compare the next file with.
 */
export const ltiAddons = pgTable(
  'lti_addons',
  {
    toolId: uuid('tool_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    domain: text('domain').notNull(),
    /** Every host its file names. Each has to stay on the list of the server, or it stops. */
    hosts: text('hosts').array().notNull(),
    maker: text('maker').notNull(),
    description: text('description'),
    /** A small PNG as a data address. */
    icon: text('icon'),
    asked: jsonb('asked').$type<AddonAccessRow>().notNull(),
    /** Set while an admin has stopped it. */
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One of each in a company.
    unique('lti_addons_domain').on(t.organisationId, t.domain),
    foreignKey({
      name: 'lti_addons_tool_fk',
      columns: [t.toolId, t.organisationId],
      foreignColumns: [ltiTools.id, ltiTools.organisationId],
    }).onDelete('cascade'),
    check('lti_addons_domain_length', sql`char_length(${t.domain}) between 1 and 253`),
    check('lti_addons_maker_length', sql`char_length(${t.maker}) between 1 and 200`),
    check('lti_addons_hosts_some', sql`cardinality(${t.hosts}) between 1 and 50`),
    check(
      'lti_addons_icon_png',
      sql`${t.icon} like 'data:image/png;base64,%' and char_length(${t.icon}) <= 65536`,
    ),
    check('lti_addons_asked_object', sql`jsonb_typeof(${t.asked}) = 'object'`),
  ],
);
