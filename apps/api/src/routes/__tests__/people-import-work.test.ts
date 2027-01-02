import { ImportCheckResponse, isReservedOwnFieldName, OWN_FIELD_LIMITS } from '@open-lms/contracts';
import { createOwnField, schema, workOf } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, seedPrincipal } from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';

let t: OpenTestDb;
let org: string;
let admin: Principal;
let run = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  run += 1;
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
});

const mail = (name: string): string => `${name}-${run}@example.test`;
const here = (name: string, more = {}) =>
  seedPerson(t.db, org, { email: mail(name), displayName: name, ...more });
/** A file with a line for each text: who, their manager, their start date. */
const fileOf = (...lines: string[]): string =>
  [
    'email,direct manager,start date',
    ...lines.map((line) => {
      const [who = '', manager = '', day = ''] = line.split(' ');
      return [mail(who), manager && mail(manager), day].join(',');
    }),
  ].join('\n');

const send = (path: string, file: string) =>
  as(t, admin).post(path).set('content-type', 'text/csv').send(file);
async function check(file: string, query = 'updateExisting=true') {
  const { body } = await send(`/people/import/check?${query}`, file).expect(200);
  const read = ImportCheckResponse.parse(body);
  // The answer has the refused lines first.
  return { ...read, rows: read.rows.toSorted((one, other) => one.line - other.line) };
}
const outcomes = async (file: string, query?: string) =>
  (await check(file, query)).rows.map(({ outcome, reason }) => reason ?? outcome);
const load = (file: string, query = 'updateExisting=true') =>
  send(`/people/import?${query}`, file).expect(200);

async function workAt(name: string) {
  const [row] = await t.db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, mail(name)));
  const { directManager, startDate } = await workOf(t.db, org, row?.id ?? '');
  return [directManager?.email ?? null, startDate];
}

describe('the direct manager in a file', () => {
  it('can be here or further down, and both are written', async () => {
    await here('ada');
    const file = fileOf('low high 2026-12-28', 'high ada', 'ada');
    expect(await outcomes(file)).toEqual(['new', 'new', 'existing']);
    await load(file);
    expect(await workAt('low')).toEqual([mail('high'), '2026-12-28']);
    expect(await workAt('high')).toEqual([mail('ada'), null]);
    expect(await outcomes(file)).toEqual(['existing', 'existing', 'existing']);
  });

  it('is nobody who is unknown, who left, or the person themselves', async () => {
    await here('gone', { status: 'deactivated', deactivatedAt: new Date() });
    expect(await outcomes(fileOf('a nobody', 'b gone', 'c c', 'd'))).toEqual([
      'unknown_manager',
      'unknown_manager',
      'own_manager',
      'new',
    ]);
  });

  it('is nobody on a line that is refused itself, over others too', async () => {
    expect(await outcomes(fileOf('low mid', 'mid high', 'high nobody', 'other'))).toEqual([
      'unknown_manager',
      'unknown_manager',
      'unknown_manager',
      'new',
    ]);
  });

  it('closes no loop, in the file or with who is here', async () => {
    expect((await outcomes(fileOf('a b', 'b a', 'c'))).slice(0, 2)).toEqual([
      'manager_loop',
      'manager_loop',
    ]);
    await here('x');
    await here('y');
    await load(fileOf('x y'));
    expect(await outcomes(fileOf('y x'))).toEqual(['manager_loop']);
    expect(await outcomes(fileOf('y x', 'x ada', 'ada'))).toEqual(['changed', 'changed', 'new']);
  });

  it('shows the change, and what a refused line said', async () => {
    await here('ada');
    await here('ben');
    await load(fileOf('ada ben 2026-12-28'));
    const { rows } = await check(fileOf('ada cleo 2026-12-29', 'cleo', 'ben nobody 2026-12-30'));
    expect(rows[0]?.changes).toEqual([
      { what: 'direct_manager', from: ['ben'], to: [mail('cleo')] },
      { what: 'start_date', from: ['2026-12-28'], to: ['2026-12-29'] },
    ]);
    expect(rows[2]).toMatchObject({ directManager: mail('nobody'), startDate: '2026-12-30' });
  });
});

it('a start date that is no day is refused by its name', async () => {
  const [row] = (await check(fileOf('a  2026-02-30'))).rows;
  expect(row).toMatchObject({ reason: 'own_not_day', reasonField: 'Start date' });
});

it('a file without the columns, or with empty cells, changes neither', async () => {
  await here('ada');
  await here('ben');
  await load(fileOf('ada ben 2026-12-28'));
  await load(`email,name\n${mail('ada')},Ada New`);
  await load(fileOf('ada'));
  expect(await workAt('ada')).toEqual([mail('ben'), '2026-12-28']);
});

it('people who are here stay as they are unless they are to be updated', async () => {
  await here('ada');
  await here('ben');
  expect(await outcomes(fileOf('ada ben'), '')).toEqual(['existing']);
  await load(fileOf('ada ben'), '');
  expect(await workAt('ada')).toEqual([null, null]);
});

it('a field of the company that already has the name keeps its column', async () => {
  const actor = { id: admin.id, organisationId: org, requestId: 'r' };
  const field = { about: 'person', kind: 'text', name: 'Start date' } as const;
  const rules = {
    limit: OWN_FIELD_LIMITS.fields,
    isReserved: (...given: Parameters<typeof isReservedOwnFieldName>) =>
      given[1] !== 'Start date' && isReservedOwnFieldName(...given),
  };
  await createOwnField(t.db, actor, { ...field, isUnique: false, managersSee: false }, rules);
  const file = fileOf('a  soon');
  expect((await check(file)).ownColumns).toEqual(['Start date']);
  await load(file);
  expect(await workAt('a')).toEqual([null, null]);
});
