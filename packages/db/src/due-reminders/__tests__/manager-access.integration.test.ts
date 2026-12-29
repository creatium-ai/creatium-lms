import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { mailQueue, roleAssignments } from '../../schema.js';
import { mappingSource } from '../../sign-in-groups.js';
import { readManagerLetter } from '../manager-letter.js';
import { team, type Team } from './managers.js';

let t: OpenTestDb;
let w: Team;
const source = mappingSource(crypto.randomUUID());
const expire = () =>
  t.db
    .update(roleAssignments)
    .set({ signedInAt: sql`now() - interval '24 hours'` })
    .where(eq(roleAssignments.source, source));

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  w = await team(t.db);
  await t.db
    .update(roleAssignments)
    .set({ source, signedInAt: sql`now() - interval '23 hours'` })
    .where(eq(roleAssignments.userId, w.manager));
});

it('skips a manager whose sign-in group was last confirmed a day ago', async () => {
  await expire();
  expect(await w.look()).toBe(0);
});

it('needs a known sign-in time for a role from a group', async () => {
  await t.db
    .update(roleAssignments)
    .set({ signedInAt: null })
    .where(eq(roleAssignments.source, source));
  expect(await w.look()).toBe(0);
});

it('checks the group again before sending and still honors an independent role', async () => {
  const email = await w.take();
  expect((await readManagerLetter(t.db, email))?.total).toBe(1);
  await expire();
  expect(await readManagerLetter(t.db, email)).toBeUndefined();
  const unit = await seedUnit(t.db, w.org);
  const other = await seedPerson(t.db, w.org, { status: 'active', displayName: 'Jo' });
  await w.role(w.manager, 'manager', unit);
  await w.join(other, unit);
  await w.give(other, 'Safety');
  expect((await readManagerLetter(t.db, email))?.people).toMatchObject([{ name: 'Jo' }]);
});
