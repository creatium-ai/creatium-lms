import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { mailQueue } from '../../schema.js';
import { takeEmail } from '../index.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it('gives each kind a turn in a company even when the other has waited longer', async () => {
  const organisationId = await seedOrganisation(t.db);
  const kinds = ['course_assigned', 'course_due', 'team_late'];
  for (const kind of kinds) {
    const sendAt = new Date(kind === 'course_due' ? 0 : 1);
    for (let n = 0; n < 2; n += 1) {
      const userId = await seedPerson(t.db, organisationId, { status: 'active' });
      await t.db.insert(mailQueue).values({ organisationId, userId, kind, sendAt, key: userId });
    }
  }
  const take = () => takeEmail(t.db, { kinds, retries: false });
  const random = vi.spyOn(Math, 'random');
  try {
    random.mockReturnValue(0.1);
    const first = await take();
    random.mockReturnValue(0.4);
    const second = await take();
    random.mockReturnValue(0.9);
    const third = await take();
    expect([first?.kind, second?.kind, third?.kind].sort()).toEqual(kinds);
  } finally {
    random.mockRestore();
  }
});
