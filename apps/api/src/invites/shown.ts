import { type Person, type PersonInvite } from '@open-lms/contracts';
import {
  invitesOf,
  type Database,
  type InviteSummary,
  type Outcome,
  type PersonRecord,
} from '@open-lms/db';
import { refusalOf, toPerson } from '../people/answer.js';
import { mayStartMail } from './mail-deadline.js';

/**
 * An outcome that was never written down is not known: the mail may be on its way or have arrived.
 * But one that nobody began in all that time never will be, as after a stop of the server.
 */
export const toInvite = (held: InviteSummary, readAt = Date.now()): PersonInvite => ({
  sentAt: held.sentAt.toISOString(),
  expiresAt: held.expiresAt.toISOString(),
  sendCount: held.sendCount,
  mail: held.mail ?? 'failed',
  ...(!held.mail && (!held.queued || mayStartMail(held.sentAt, readAt)) ? { unsure: true } : {}),
});

const mayHoldInvite = (record: PersonRecord): boolean =>
  record.status === 'invited' && !record.hasSignedIn;

/** People as they are answered, each with the invite they are waiting on. One read for all. */
export async function shownPeople(
  db: Database,
  organisationId: string,
  records: readonly PersonRecord[],
): Promise<Person[]> {
  const waiting = records.filter(mayHoldInvite).map((record) => record.id);
  // A read begun before the deadline may miss a handoff that finishes while it waits.
  const readAt = Date.now();
  const held = await invitesOf(db, organisationId, waiting);
  return records.map((record) => {
    const invite = held.get(record.id);
    return { ...toPerson(record), invite: invite ? toInvite(invite, readAt) : null };
  });
}

export async function shownPerson(
  db: Database,
  organisationId: string,
  outcome: Outcome,
): Promise<Person> {
  if (!outcome.ok) {
    throw refusalOf(outcome.refused);
  }
  const [person] = await shownPeople(db, organisationId, [outcome.person]);
  return person;
}
