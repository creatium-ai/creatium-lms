import { oneSpelling } from '@open-lms/contracts';
import { oneSpelling as inTheDatabase, readsAs } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const SPACES = Array.from({ length: 0x10000 }, (_, code) => String.fromCharCode(code)).filter(
  (letter) => /\s/.test(letter),
);
const TYPED = [
  ...SPACES.map((space) => `Sales${space}${space} EU`),
  'Cafe\u0301',
  '\u0958',
  ' Sales ',
];

// One rule in three places, as the contracts and the database package do not use each other.
it('is the same in the contracts, in the database package and in a query', async () => {
  expect(TYPED.map(inTheDatabase)).toEqual(TYPED.map(oneSpelling));
  const stored = TYPED.map((name) => name.trim());
  const asked = stored.map((name) => readsAs(sql`${name}::text`, oneSpelling(name)));
  const { rows } = await t.db.execute(sql`select array[${sql.join(asked, sql`, `)}] as same`);
  expect(rows[0]).toEqual({ same: stored.map(() => true) });
});
