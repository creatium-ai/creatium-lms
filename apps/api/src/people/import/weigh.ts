import { NO_LONGER_GIVEN, type ImportOutcome, type Role } from '@open-lms/contracts';
import {
  listUnitNames,
  ownValuesOfMany,
  peopleAt,
  peopleCapacity,
  type Database,
} from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { peoplePolicy } from '../policy.js';
import { judgeAll, refuseLine, type Judged } from './judge.js';
import { type ImportFile } from './lines.js';
import { ownCellsReader } from './own-cells.js';
import { teamFinder } from './teams.js';
import { refuseSameTexts } from './unique.js';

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
  { lines, ownFields }: ImportFile,
  updateExisting: boolean,
): Promise<Weighed> {
  const { organisationId } = principal;
  const emails = lines.flatMap(({ email }) => email ?? []);
  const teams = lines.some(({ cells }) => cells.team !== '');
  const units = teams ? await listUnitNames(db, organisationId) : [];
  const names = new Map(units.map(({ id, name }) => [id, name]));
  const here = await peopleAt(db, organisationId, emails);
  const updated = updateExisting ? [...here.values()].map(({ id }) => id) : [];
  const fieldIds = ownFields.map(({ id }) => id);
  const known = {
    here,
    findTeam: teamFinder(units),
    mayGive: mayGive(principal),
    mayChange: (roles: string[]) => RULES.people.mayManage(principal.roles, roles),
    ownCells: ownCellsReader(lines, ownFields),
    ownValues: await ownValuesOfMany(db, organisationId, updated, fieldIds),
  };
  const judged = judgeAll(lines, known, updateExisting);
  await refuseSameTexts(db, organisationId, ownFields, judged);
  return {
    judged,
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
    refuseLine(row, 'people_limit');
  }
  return excess.length ? { peopleLimit: room.limit, overLimit: excess.length } : undefined;
}
