import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { courses, shelf } from './contents.js';
import { ties } from './ties.js';
import { openUndoableWorld, type UndoableWorld } from './world.js';

/** Who is in it. Each signs in by this name. */
const PEOPLE = {
  ada: 'Ada Admin',
  boris: 'Boris Second',
  max: 'Max Overall',
  mona: 'Mona Northlead',
  arno: 'Arno Author',
  lena: 'Lena Learner',
  luis: 'Luis Other',
  gina: 'Gina Everywhere',
} as const;
export type Name = keyof typeof PEOPLE;

export type Ids<K extends string> = Record<K, string>;

async function people({ db, org }: UndoableWorld): Promise<Ids<Name>> {
  const ids: Partial<Ids<Name>> = {};
  for (const [name, displayName] of Object.entries(PEOPLE)) {
    const values = { externalId: name, status: 'active', displayName } as const;
    ids[name as Name] = await seedPerson(db, org, { ...values, email: `${name}@example.test` });
  }
  const { ada, boris, max, arno } = ids as Ids<Name>;
  const has = (userId: string, role: string) => ({ organisationId: org, userId, role });
  await db
    .insert(schema.roleAssignments)
    .values([has(ada, 'it_admin'), has(boris, 'admin'), has(max, 'manager'), has(arno, 'author')]);
  return ids as Ids<Name>;
}

type Unit = 'Division' | 'North' | 'South';

/** Division has North and South under it. Mona leads North, and Gina is in both. */
async function units({ sure }: UndoableWorld, who: Ids<Name>): Promise<Ids<Unit>> {
  const make = async (name: Unit, parentId?: string) =>
    (await sure('ada', 'post', '/org-units', { name, kind: 'team', parentId })).id;
  const Division = await make('Division');
  const [North, South] = [await make('North', Division), await make('South', Division)];
  const put = (unit: string, rest: string) => sure('ada', 'put', `/org-units/${unit}/${rest}`);
  await put(North, `members/${who.lena}`);
  await put(North, `members/${who.gina}`);
  await put(South, `members/${who.gina}`);
  await put(South, `members/${who.luis}`);
  await put(North, `roles/manager/people/${who.mona}`);
  await put(South, `roles/manager/people/${who.gina}`);
  return { Division, North, South };
}

async function groups({ sure }: UndoableWorld, who: Ids<Name>) {
  const make = async (name: string, personIds: string[]) => {
    const { id } = await sure('ada', 'post', '/groups', { name });
    if (personIds.length > 0) {
      await sure('ada', 'post', `/groups/${id}/members/add`, { personIds });
    }
    return id;
  };
  return {
    Newcomers: await make('Newcomers', [who.lena, who.gina]),
    Veterans: await make('Veterans', [who.luis, who.gina]),
    'Nobody yet': await make('Nobody yet', []),
  };
}

/** One company in which everything points at something else. */
export async function openCompany() {
  const w = await openUndoableWorld();
  const who = await people(w);
  const has = {
    who,
    units: await units(w, who),
    groups: await groups(w, who),
    shelf: await shelf(w),
  };
  const made = { ...has, courses: await courses(w, has.shelf) };
  return { ...w, ...made, ...(await ties(w, made)) };
}
export type Company = Awaited<ReturnType<typeof openCompany>>;
