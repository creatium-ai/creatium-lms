import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolments, users } from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { listGradebookPeople, type GradebookKey } from '../gradebook.js';

let t: OpenTestDb;
let organisationId: string;
let courseId: string;

async function add(displayName: string | null, email: string, removed = false) {
  const userId = await seedPerson(t.db, organisationId, { displayName, email, status: 'active' });
  const removedAt = removed ? new Date() : null;
  await t.db.insert(enrolments).values({ organisationId, userId, courseId, removedAt });
  return userId;
}

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
  courseId = await seedCourse(t.db, organisationId);
  await add('Cy', 'zoe@example.test');
  await add('ana', 'a1@example.test');
  await add('Ana', 'a2@example.test');
  await add(null, 'bo@example.test');
  await add('Gone', 'gone@example.test', true);
  const left = await add('Left', 'left@example.test');
  await t.db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, left));
});
afterAll(async () => {
  await t.close();
});

const page = (more: { search?: string; after?: GradebookKey; limit?: number } = {}) =>
  listGradebookPeople(t.db, {
    scope: wholeOrganisation(organisationId),
    courseId,
    limit: 10,
    ...more,
  });
const names = (items: { displayName: string | null; email: string | null }[]) =>
  items.map(({ displayName, email }) => displayName ?? email);

describe('the people of a gradebook', () => {
  it('are those who have the course now, by name, with an email only for want of one', async () => {
    const { items } = await page();
    expect(names(items).slice(2)).toEqual(['bo@example.test', 'Cy']);
    expect(items.map(({ email }) => email)).toEqual([null, null, 'bo@example.test', null]);
  });

  it('come in pages without a gap or a repeat, also between equal names', async () => {
    const seen: string[] = [];
    let after: GradebookKey | undefined;
    for (let turn = 0; turn < 4; turn += 1) {
      const { items, next } = await page({ limit: 1, after });
      seen.push(...items.map(({ userId }) => userId));
      after = next ?? undefined;
    }
    expect(after).toBeUndefined();
    expect(new Set(seen).size).toBe(4);
  });

  it('are found by the name that is shown, never by an email that is not', async () => {
    expect((await page({ search: 'ANA' })).items).toHaveLength(2);
    expect(names((await page({ search: 'bo@' })).items)).toEqual(['bo@example.test']);
    expect((await page({ search: 'zoe' })).items).toEqual([]);
  });

  it('are nobody in a scope of no team', async () => {
    const scope = { organisationId, units: [] };
    expect((await listGradebookPeople(t.db, { scope, courseId, limit: 10 })).items).toEqual([]);
  });
});
