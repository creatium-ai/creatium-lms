import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  ImportCheckResponse,
  isReservedOwnFieldName,
  OWN_FIELD_LIMITS,
  type ImportRow,
} from '@open-lms/contracts';
import * as openLmsDb from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { as, seedPrincipal } from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';

vi.mock('@open-lms/db', async (load) => {
  const real = await load<typeof openLmsDb>();
  return { ...real, ownValuesOfMany: vi.fn(real.ownValuesOfMany) };
});
const { createOwnField, ownValuesOfMany } = openLmsDb;

/** As many lines as are read at a time, so the last ones below are in another part. */
const PART = 1000;

let t: OpenTestDb;
let org: string;
let admin: Principal;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  const actor = { id: admin.id, organisationId: org, requestId: 'r' };
  const field = {
    ...({ about: 'person', kind: 'text', name: 'Badge' } as const),
    ...{ isUnique: true, managersSee: false },
  };
  const limits = { limit: OWN_FIELD_LIMITS.fields, isReserved: isReservedOwnFieldName };
  expect(await createOwnField(t.db, actor, field, limits)).toMatchObject({ ok: true });
});

const mail = (name: string): string => `${name}@example.test`;
const send = (path: string, file: string) =>
  as(t, admin).post(`${path}?updateExisting=true`).set('content-type', 'text/csv').send(file);

/** A part of others, with some lines before them and some after. */
function around(first: string[], last: string[]): string {
  const others = Array.from({ length: PART }, (_, n) => `${mail(`other${n}`)},o-${n}`);
  return ['email,badge', ...first, ...others, ...last].join('\n');
}

async function rowsOf(file: string): Promise<ImportRow[]> {
  const { body } = await send('/people/import/check', file).expect(200);
  return ImportCheckResponse.parse(body).rows;
}

it('holds a long file against what people have, some of them at a time', async () => {
  await send('/people/import', around([`${mail('ada')},a`], [`${mail('bo')},b`])).expect(200);
  vi.mocked(ownValuesOfMany).mockClear();

  const rows = await rowsOf(around([`${mail('ada')},a2`], [`${mail('bo')},b2`]));

  const changed = rows.filter(({ outcome }) => outcome === 'changed');
  expect(changed.map(({ line, ownChanges }) => [line, ownChanges])).toEqual([
    [2, [[0, 'a', 'a2']]],
    [PART + 3, [[0, 'b', 'b2']]],
  ]);
  const asked = vi.mocked(ownValuesOfMany).mock.calls.map(([, , people]) => people.length);
  expect(asked).toEqual([PART, 2]);
});

it('compares lines that are far from each other in the file', async () => {
  await seedPerson(t.db, org, { email: mail('cy'), scimUserName: 'cy@sync.example.test' });
  const cy = [`${mail('cy')},c1`, 'cy@sync.example.test,c2'];
  const rows = await rowsOf(around([`${mail('ada')},Same`, cy[0]], [`${mail('bo')},same`, cy[1]]));
  const refused = rows.filter(({ outcome }) => outcome === 'refused');
  expect(refused.map(({ line, reason }) => [line, reason])).toEqual([
    [2, 'own_twice'],
    [PART + 4, 'own_twice'],
    [PART + 5, 'duplicate'],
  ]);
});
