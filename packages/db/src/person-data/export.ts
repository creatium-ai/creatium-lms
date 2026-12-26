import { recordAudit } from '../audit.js';
import { standingOver, type StandingRefusal } from '../people/change.js';
import { OVER_ONESELF } from '../people/own-name.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { readPersonData, type TakeRows } from './read.js';

export type PersonDataOutcome = { ok: true } | { ok: false; refused: StandingRefusal };

/**
 * Reads everything the LMS keeps about a person, for somebody who may change that person, and
 * writes down who asked. The record comes last, so it is there only when there is a file, and by
 * the same rule asked again: whoever lost the right in between gets nothing.
 */
export async function exportPersonData(
  db: Database,
  { actor, policy, personId }: { actor: PeopleActor; policy: PeoplePolicy; personId: string },
  take: TakeRows,
): Promise<PersonDataOutcome> {
  const targetId = personId.toLowerCase();
  const before = await db.transaction((tx) => standingOver(tx, actor, policy, targetId));
  if (typeof before === 'string') {
    return { ok: false, refused: before };
  }
  await readPersonData(db, { organisationId: actor.organisationId, userId: targetId }, take);
  return db.transaction(async (tx) => {
    const after = await standingOver(tx, actor, policy, targetId);
    if (typeof after === 'string') {
      return { ok: false, refused: after };
    }
    await recordAudit(tx, actor, { action: 'person.data_exported', targetId, details: {} });
    return { ok: true };
  });
}

/** The same for the actor's own data. There is no id to give, so it can be nobody else's. */
export const exportOwnData = (
  db: Database,
  actor: PeopleActor,
  take: TakeRows,
): Promise<PersonDataOutcome> =>
  exportPersonData(db, { actor, policy: OVER_ONESELF, personId: actor.id }, take);
