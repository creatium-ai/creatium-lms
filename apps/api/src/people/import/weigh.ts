import { NO_LONGER_GIVEN, type ImportOutcome, type Role } from '@open-lms/contracts';
import { listUnitNames, peopleAt, peopleCapacity, type Database } from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { peoplePolicy } from '../policy.js';
import { judgeAll, type Judged } from './judge.js';
import { type ImportLine } from './lines.js';
import { teamFinder } from './teams.js';

export const RULES = {
  people: peoplePolicy('people.manage'),
  roles: peoplePolicy('roles.manage'),
};

// As when a role is given on a page, and never the role of the first person: a file gives `admin`.
const mayGive =
  ({ roles }: Principal) =>
  (role: Role): boolean =>
    role !== RULES.roles.protectedRole &&
    role !== NO_LONGER_GIVEN &&
    RULES.roles.mayAct(roles) &&
    RULES.roles.mayAssign(roles, role);

export interface Weighed {
  judged: Judged[];
  teamName: (id: string) => string;
}

/** Holds every line against the organisation as it is now. Changes nothing. */
export async function weighLines(
  db: Database,
  principal: Principal,
  lines: readonly ImportLine[],
  updateExisting: boolean,
): Promise<Weighed> {
  const { organisationId } = principal;
  const emails = lines.flatMap(({ email }) => email ?? []);
  const teams = lines.some(({ cells }) => cells.team !== '');
  const units = teams ? await listUnitNames(db, organisationId) : [];
  const names = new Map(units.map(({ id, name }) => [id, name]));
  const known = {
    here: await peopleAt(db, organisationId, emails),
    findTeam: teamFinder(units),
    mayGive: mayGive(principal),
    mayChange: (roles: string[]) => RULES.people.mayManage(principal.roles, roles),
  };
  return {
    judged: judgeAll(lines, known, updateExisting),
    teamName: (id) => names.get(id) ?? '',
  };
}

export const howMany = (judged: readonly Judged[], outcome: ImportOutcome): number =>
  judged.filter((one) => one.outcome === outcome).length;

/** Refuses the new people there is no place for, the last of the file first. */
export async function capacityRefusals(db: Database, organisationId: string, judged: Judged[]) {
  const room = await peopleCapacity(db, organisationId);
  if (!room) {
    return undefined;
  }
  const excess = judged.filter(({ outcome }) => outcome === 'new').slice(room.remaining);
  for (const row of excess) {
    row.outcome = 'refused';
    row.reason = 'people_limit';
    delete row.person;
  }
  return excess.length ? { peopleLimit: room.limit, overLimit: excess.length } : undefined;
}
