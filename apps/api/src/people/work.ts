import { type Person } from '@open-lms/contracts';
import { workOf, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';

/**
 * Who a person reports to and since when they work here, for whoever may change people. Nobody else
 * is told, not even that there is such a thing.
 */
export async function workFor(
  db: Database,
  { organisationId, permissions }: Principal,
  id: string,
): Promise<Pick<Person, 'work'>> {
  return permissions.includes('people.manage')
    ? { work: await workOf(db, organisationId, id) }
    : {};
}
