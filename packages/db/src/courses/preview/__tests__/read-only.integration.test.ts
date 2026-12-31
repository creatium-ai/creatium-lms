import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '../../../index.js';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  sqlStateOf,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { readOnly } from '../read-only.js';

const REFUSED_AS_READ_ONLY = '25006';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});
afterAll(() => t.close());

describe('the database as the preview has it', () => {
  it('reads', async () => {
    const id = await seedCourse(t.db, organisationId);

    const found = await readOnly(() => t.db)((tx) => tx.select().from(schema.courses));

    expect(found.map((course) => course.id)).toEqual([id]);
  });

  it('refuses a new row, a change and a removal', async () => {
    const read = readOnly(() => t.db);
    const course = { organisationId, title: 'New' };

    const states = [
      await sqlStateOf(read((tx) => tx.insert(schema.courses).values(course))),
      await sqlStateOf(read((tx) => tx.update(schema.courses).set({ title: 'Other' }))),
      await sqlStateOf(read((tx) => tx.delete(schema.courses))),
    ];

    expect(states).toEqual(Array(3).fill(REFUSED_AS_READ_ONLY));
  });
});
