import { type PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedModule } from '../../__tests__/module-seeds.js';
import { newPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  type OpenTestDb,
  type TestDb,
} from '../../__tests__/test-db.js';
import { MiB, seedVideo } from '../../__tests__/video-seeds.js';
import { saveCoursePicture } from '../../courses/cover.js';
import { addScormPackage } from '../../courses/scorm/packages.js';
import { insertPerson } from '../../people/edit.js';
import * as schema from '../../schema.js';
import { attachVideo } from '../attach.js';
import { startVideoUpload } from '../uploads.js';

let t: OpenTestDb;
let org: string;
let said: string[] = [];
/** The same database, noting every statement. */
let db: TestDb;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const client = (t.db as unknown as { $client: PGlite }).$client;
  db = drizzle(client, { schema, logger: { logQuery: (text) => void said.push(text) } });
});
beforeEach(() => void (said = []));
afterAll(() => t.close());

const LOCKS = {
  rules: /enrolment_rules_lock/,
  course: /from "courses".* for no key update$/s,
  company: /from "organisations".* for (share|no key update)$/s,
};
/** The locks in the order they were first asked for. */
const locks = () =>
  said
    .flatMap((text) => Object.entries(LOCKS).flatMap(([name, is]) => (is.test(text) ? name : [])))
    .filter((name, at, all) => all.indexOf(name) === at);

// Adding a person holds the company and then applies the rules, which name courses. So none of these
// takes the rules, and each holds its course in the way that lets a rule name it.
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
async function complete(courseId: string, place: { moduleId?: string } = {}) {
  const { id } = await seedVideo(t.db, org, courseId, { state: 'completing', ...place });
  expect(await attachVideo(db, unnamed(org), id, PROBED)).toMatchObject({ status: 'attached' });
}
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const WRITERS: Record<string, (courseId: string) => Promise<unknown>> = {
  'starting an upload': (courseId) =>
    startVideoUpload(
      db,
      unnamed(org),
      { courseId, fileName: 'a.mp4', byteSize: 10 },
      { maxBytes: 100, partSize: 8 * MiB, openPerCourse: 9, openPerOrganisation: 9 },
    ),
  'completing one': (courseId) => complete(courseId),
  'adding a package': (courseId) => addScormPackage(db, unnamed(org), newPackage(courseId)),
  'saving a picture': (courseId) =>
    saveCoursePicture(db, unnamed(org), courseId, {
      contentType: 'image/png',
      bytes: Buffer.from('x'),
    }),
};

it.each(Object.entries(WRITERS))(
  '%s takes the course and the company, no rules',
  async (_, run) => {
    await run(await seedCourse(t.db, org, EMPTY));
    expect(locks()).toEqual(['course', 'company']);
  },
);

it('completing one for a module takes the rules first, as every change of items does', async () => {
  const courseId = await seedCourse(t.db, org, { ...EMPTY, hasModules: true });
  const { id: moduleId } = await seedModule(t.db, { organisationId: org, courseId });
  await complete(courseId, { moduleId });
  expect(locks()).toEqual(['rules', 'course', 'company']);
});

it('adding a person takes the company before the rules are applied', async () => {
  const given = { email: 'new@example.test', displayName: null };
  await db.transaction((tx) => insertPerson(tx, unnamed(org), given));
  expect(locks()).toEqual(['company']);
});
