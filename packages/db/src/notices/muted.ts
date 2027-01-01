import { sql, type SQL } from 'drizzle-orm';
import { type NOTICE_CHANNELS, type NOTICES } from '../schema/muted-notices.js';

export type Notice = (typeof NOTICES)[number];
export type NoticeChannel = (typeof NOTICE_CHANNELS)[number];

/** Somebody in a query, by the columns that name them. */
export interface PersonColumns {
  organisationId: SQL;
  userId: SQL;
}

/**
 * Whether the person turned this notice off. Asked where it is added and again right before it goes
 * out. Looked up by the person, and never as a join, for the reason `sendable` gives.
 */
export const isMuted = (
  { organisationId, userId }: PersonColumns,
  notice: Notice,
  channel: NoticeChannel,
): SQL =>
  sql`coalesce((select true from muted_notices mute
    where mute.organisation_id = ${organisationId} and mute.user_id = ${userId}
      and mute.notice = ${notice} and mute.channel = ${channel}), false)`;
