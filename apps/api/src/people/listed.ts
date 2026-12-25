import { type ListedPerson } from '@open-lms/contracts';
import {
  rolesOverUnits,
  teamsOf,
  type Database,
  type PersonRecord,
  type UnitScope,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { shownPeople } from '../invites/shown.js';
import { learningFor } from './learning.js';

interface Reader {
  principal: Principal;
  /** Whose people the caller may read. */
  scope: UnitScope;
}

/** A page of people with their teams, roles over teams and learning: one read for each, however many people. */
export async function listedPeople(
  db: Database,
  { principal, scope }: Reader,
  records: readonly PersonRecord[],
): Promise<ListedPerson[]> {
  const ids = records.map((record) => record.id);
  const people = await shownPeople(db, principal.organisationId, records);
  const teams = await teamsOf(db, scope, ids);
  const unitRoles = await rolesOverUnits(db, scope, ids);
  const learningBy = await learningFor(db, principal, ids);
  return people.map((person) => ({
    ...person,
    teams: teams.get(person.id) ?? { items: [], total: 0 },
    unitRoles: unitRoles.get(person.id) ?? [],
    learning: learningBy(person.id),
  }));
}
