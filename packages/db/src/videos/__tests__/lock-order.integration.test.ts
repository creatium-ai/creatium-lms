import { type PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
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
  course: /from "courses".* for update$/s,
  company: /from "organisations".* for (share|no key update)$/s,
};
/** The locks in the order they were first asked for. */
const locks = () =>
  said
    .flatMap((text) => Object.entries(LOCKS).flatMap(([name, is]) => (is.test(text) ? name : [])))
    .filter((name, at, all) => all.indexOf(name) === at);

// Two of these at once wait for each other forever if one takes the company, and one the rules or
// the course, before the other. Adding a person applies the rules, and those hold courses.
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const WRITERS: Record<string, (courseId: string) => Promise<unknown>> = {
  'starting an upload': (courseId) =>
    startVideoUpload(
      db,
      unnamed(org),
      { courseId, fileName: 'a.mp4', byteSize: 10 },
      { maxBytes: 100, partSize: 8 * MiB, openPerCourse: 9, openPerOrganisation: 9 },
    ),
  'completing one': async (courseId) => {
    const { id } = await seedVideo(t.db, org, courseId, { state: 'completing' });
    const probed = {
      contentType: 'video/mp4',
      codecs: 'avc1.64001f',
      durationSeconds: 60,
    } as const;
    expect(await attachVideo(db, unnamed(org), id, probed)).toMatchObject({ status: 'attached' });
  },
  'adding a package': (courseId) => addScormPackage(db, unnamed(org), newPackage(courseId)),
  'saving a picture': (courseId) =>
    saveCoursePicture(db, unnamed(org), courseId, {
      contentType: 'image/png',
      bytes: Buffer.from('x'),
    }),
};

it.each(Object.entries(WRITERS))('%s takes the rules, the course, the company', async (_, run) => {
  await run(await seedCourse(t.db, org, EMPTY));
  expect(locks()).toEqual(['rules', 'course', 'company']);
});

it('adding a person takes the rules before the company', async () => {
  const given = { email: 'new@example.test', displayName: null };
  await db.transaction((tx) => insertPerson(tx, unnamed(org), given));
  expect(locks()).toEqual(['rules', 'company']);
});
