import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { joinUnit } from '../../__tests__/enrolment-rules.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { createCourse } from '../authoring.js';
import { countCourses, listCourses, type CourseFilter } from '../course-list.js';

let t: OpenTestDb;
let org: string;
let unit: string;
const AUTHOR = crypto.randomUUID();
const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false };

/** Every course here is in two organizations, to show that only one of them is counted. */
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const other = await seedOrganisation(t.db);
  for (const organisationId of [other, org]) {
    await seedCourse(t.db, organisationId, { title: 'Price talk', category: 'Sales' });
    await seedCourse(t.db, organisationId, { title: 'Price film', ...VIDEO_CONTENT });
    await seedCourse(t.db, organisationId, { title: 'Café rules', category: 'sales' });
    await seedCourse(t.db, organisationId, { title: 'First week', ...EMPTY });
    const actor = { organisationId, id: AUTHOR, requestId: 'made' };
    await createCourse(t.db, actor, { title: 'My own', description: null, content: null });
    const enrolled = await seedEnrolment(t.db, organisationId, { title: 'Fire safety' });
    unit = await seedUnit(t.db, organisationId);
    await joinUnit(t.db, enrolled, unit);
  }
});
afterAll(() => t.close());

const FILTERS: [string, () => Partial<CourseFilter>, number][] = [
  ['no filter', () => ({}), 6],
  ['a search', () => ({ search: 'price' }), 2],
  ['a search without the accent', () => ({ search: 'cafe' }), 1],
  ['those published', () => ({ published: true }), 4],
  ['drafts', () => ({ published: false }), 2],
  ['those that open one thing', () => ({ single: true }), 4],
  ['those made of modules', () => ({ single: false }), 2],
  ['one type', () => ({ kind: 'video' }), 1],
  ['a category in any letter case', () => ({ category: 'SALES' }), 2],
  ['no category', () => ({ category: '' }), 4],
  ['those one person made', () => ({ madeBy: AUTHOR }), 1],
  ['several filters', () => ({ search: 'price', category: 'sales', published: true }), 1],
  ['what the people of a unit take', () => ({ learnersIn: scopeOf([unit]) }), 1],
  ['nobody’s unit', () => ({ learnersIn: scopeOf([]) }), 0],
  ['nothing that is there', () => ({ search: 'nowhere' }), 0],
];
const scopeOf = (units: string[]) => ({ organisationId: org, units });
const filterOf = (filter: Partial<CourseFilter>) => ({
  organisationId: org,
  limit: 100,
  ...filter,
});

describe('how many courses there are', () => {
  it.each(FILTERS)('is what the list has for %s, of this organisation only', async (_, of, n) => {
    const filter = filterOf(of());
    expect((await listCourses(t.db, filter)).items).toHaveLength(n);
    expect(await countCourses(t.db, filter)).toBe(n);
  });

  it('is the same on a later page, whatever the size of a page', async () => {
    const { next } = await listCourses(t.db, filterOf({ limit: 4 }));
    expect(next).not.toBeNull();
    expect(await countCourses(t.db, filterOf({ limit: 4, after: next ?? undefined }))).toBe(6);
  });
});
