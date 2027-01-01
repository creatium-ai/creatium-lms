import { NO_LONGER_GIVEN, type ImportOutcome, type Role } from '@open-lms/contracts';
import {
  listUnitNames,
  ownValuesOfMany,
  peopleAt,
  peopleCapacity,
  type Database,
  type OwnFieldRow,
  type OwnValuesOfMany,
  type PersonHere,
} from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { peoplePolicy } from '../policy.js';
import { judgeAll, refuseLine, type Judged } from './judge.js';
import { type Known } from './cells.js';
import { type ImportFile, type ImportLine } from './lines.js';
import { ownCellsReader } from './own-cells.js';
import { refuseManagers } from './managers.js';
import { teamFinder } from './teams.js';
import { refuseSameTexts } from './unique.js';
import { managerEmail, workCellsReader } from './work-cells.js';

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

// How many lines are held against what people have in own fields at a time. All 20,000 with 20
// fields each are more than the API has memory for next to the rest of the file.
const PART = 1000;

/** What becomes of each line, a part of the file after the other. */
async function judgeInParts(
  lines: readonly ImportLine[],
  updateExisting: boolean,
  known: Omit<Known, 'ownValues'>,
  valuesOf: (people: string[]) => Promise<OwnValuesOfMany>,
): Promise<Judged[]> {
  const judged: Judged[] = [];
  for (let at = 0; at < lines.length; at += PART) {
    const part = lines.slice(at, at + PART);
    const people = part.flatMap(({ email = '' }) => known.here.get(email)?.id ?? []);
    const ownValues = await valuesOf(updateExisting ? people : []);
    judged.push(...judgeAll(part, { ...known, ownValues }, updateExisting));
  }
  return judged;
}

interface Together {
  ownFields: readonly OwnFieldRow[];
  judged: readonly Judged[];
  here: ReadonlyMap<string, PersonHere>;
}

/** Refuses what only the whole file can tell. Each can refuse a line the other one counted on. */
async function refuseTogether(
  db: Database,
  organisationId: string,
  { ownFields, judged, here }: Together,
): Promise<void> {
  let refused = -1;
  while (refused !== howMany(judged, 'refused')) {
    await refuseSameTexts(db, organisationId, ownFields, judged);
    refused = howMany(judged, 'refused');
    await refuseManagers(db, organisationId, judged, here);
  }
}

/** Holds every line against the organisation as it is now. Changes nothing. */
export async function weighLines(
  db: Database,
  principal: Principal,
  { lines, ownFields }: ImportFile,
  updateExisting: boolean,
): Promise<Weighed> {
  const { organisationId } = principal;
  const emails = lines.flatMap((line) => [line.email ?? [], managerEmail(line) ?? []].flat());
  const teams = lines.some(({ cells }) => cells.team !== '');
  const units = teams ? await listUnitNames(db, organisationId) : [];
  const names = new Map(units.map(({ id, name }) => [id, name]));
  const here = await peopleAt(db, organisationId, emails);
  const fieldIds = ownFields.map(({ id }) => id);
  const known = {
    here,
    seen: new Set<string>(),
    findTeam: teamFinder(units),
    mayGive: mayGive(principal),
    mayChange: (roles: string[]) => RULES.people.mayManage(principal.roles, roles),
    ownCells: ownCellsReader(lines, ownFields),
    workCells: workCellsReader(lines, here),
    unique: new Set(ownFields.flatMap(({ id, isUnique }) => (isUnique ? [id] : []))),
  };
  const judged = await judgeInParts(lines, updateExisting, known, (people) =>
    ownValuesOfMany(db, organisationId, people, fieldIds),
  );
  await refuseTogether(db, organisationId, { ownFields, judged, here });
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
