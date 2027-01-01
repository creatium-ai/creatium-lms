import { recordAudit } from '../audit.js';
import { standingOver, type StandingRefusal } from '../people/change.js';
import { OVER_ONESELF } from '../people/own-name.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { readPersonData, type TakeRows } from './read.js';

export type PersonDataOutcome<File> =
  { ok: true; file: File } | { ok: false; refused: StandingRefusal };

/** What makes a file of the rows. When it throws, there is no file and no record. */
export interface PersonDataFile<File> {
  take: TakeRows;
  finish: () => Promise<File>;
}

/**
 * Reads everything the LMS keeps about a person, for somebody who may change that person, and
 * writes down who asked. Their private notes come only when they ask for themselves.
 * The record comes last, so it is there only when there is a finished file,
 * and by the same rule asked again: whoever lost the right in between gets nothing.
 */
export async function exportPersonData<File>(
  db: Database,
  { actor, policy, personId }: { actor: PeopleActor; policy: PeoplePolicy; personId: string },
  { take, finish }: PersonDataFile<File>,
): Promise<PersonDataOutcome<File>> {
  const targetId = personId.toLowerCase();
  const before = await db.transaction((tx) => standingOver(tx, actor, policy, targetId));
  if (typeof before === 'string') {
    return { ok: false, refused: before };
  }
  const isOneself = targetId === actor.id.toLowerCase();
  await readPersonData(
    db,
    { organisationId: actor.organisationId, userId: targetId, isOneself },
    take,
  );
  const file = await finish();
  return db.transaction(async (tx) => {
    const after = await standingOver(tx, actor, policy, targetId);
    if (typeof after === 'string') {
      return { ok: false, refused: after };
    }
    await recordAudit(tx, actor, { action: 'person.data_exported', targetId, details: {} });
    return { ok: true, file };
  });
}

/** The same for the actor's own data. There is no id to give, so it can be nobody else's. */
export const exportOwnData = <File>(
  db: Database,
  actor: PeopleActor,
  file: PersonDataFile<File>,
): Promise<PersonDataOutcome<File>> =>
  exportPersonData(db, { actor, policy: OVER_ONESELF, personId: actor.id }, file);
