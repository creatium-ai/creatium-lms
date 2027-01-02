import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person was sent, why they were chosen, what they turned off, and their phones. */
export const NOTIFICATION_TABLES: readonly GivenTable[] = [
  {
    table: schema.notificationGroupMembers,
    time: schema.notificationGroupMembers.createdAt,
    file: 'person',
    as: 'notification_groups',
    why: 'when they joined notification groups',
    gives: columns('created_at'),
    leaves: [...PLACE, 'group_id'],
    whose: own,
    reads: { group: sql`(select g.name from notification_groups g where g.id=group_id)` },
  },
  {
    table: schema.notificationPeople,
    time: schema.notificationPeople.createdAt,
    file: 'person',
    as: 'notification_people',
    why: 'when they were chosen for notifications',
    gives: columns('created_at'),
    leaves: [...PLACE, 'notification_id'],
    whose: own,
  },
  {
    table: schema.mutedNotices,
    time: schema.mutedNotices.createdAt,
    file: 'person',
    as: 'notices_off',
    why: 'the emails and alerts they turned off',
    gives: columns('notice channel created_at'),
    leaves: PLACE,
    whose: own,
  },
  {
    table: schema.pushDevices,
    time: schema.pushDevices.createdAt,
    file: 'person',
    as: 'devices',
    why: 'where they asked for phone alerts',
    gives: columns('platform created_at'),
    leaves: columns('id organisation_id user_id token key_hash time_zone seen_at'),
    whose: own,
  },
  {
    table: schema.notificationReceipts,
    time: schema.notificationReceipts.sentAt,
    file: 'person',
    as: 'notifications',
    why: 'when they received and opened notifications',
    gives: columns('sent_at opened_at'),
    leaves: [...PLACE, 'notification_id', 'pushed_at'],
    whose: own,
  },
];
