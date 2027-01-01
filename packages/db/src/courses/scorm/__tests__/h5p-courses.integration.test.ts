import { afterAll, beforeAll, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../../__tests__/course-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { packagesPlayed } from '../../modules/index.js';
import { coursesOfH5p } from '../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const aCourse = () => seedCourse(t.db, org, { published: false, ...LINK_CONTENT });

it('are those that play it now, in their own company', async () => {
  const [now, before, never] = [await aCourse(), await aCourse(), await aCourse()];
  await seedScormPackage(t.db, org, now);
  await seedScormPackage(t.db, org, now, { scormVersion: 'h5p_silent' });
  await seedScormPackage(t.db, org, before, { scormVersion: 'h5p' });
  await seedScormPackage(t.db, org, before);
  await seedScormPackage(t.db, org, never);
  const all = [now, before, never];
  expect([...(await coursesOfH5p(t.db, org, all))]).toEqual([now]);
  expect((await coursesOfH5p(t.db, await seedOrganisation(t.db), all)).size).toBe(0);
  expect((await coursesOfH5p(t.db, org, [])).size).toBe(0);
  expect((await packagesPlayed(t.db, org, now)).get(now)?.scorm).toMatchObject({ format: 'h5p' });
});
