import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { deleteCourse } from '../delete.js';
import { addReadyCourses, type ReadyCourse } from '../ready-courses.js';
import { addSampleCourse } from '../sample.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const PAGE = 'https://learn.example.test/entry/sample.html';
const READY: ReadyCourse = {
  title: 'Ready',
  description: 'All of it',
  category: null,
  objectives: [],
  modules: [
    { title: 'One', items: [{ type: 'link', title: 'Page', description: null, url: PAGE }] },
  ],
};

describe.skipIf(!url)(
  'a course the LMS gives, asked for after it was deleted, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'sample_races');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());

    const WAYS = [
      ['the sample course', (actor: AuditActor) => addSampleCourse(db, actor, PAGE)],
      ['a ready course', (actor: AuditActor) => addReadyCourses(db, actor, [READY])],
    ] as const;

    async function deletedOnes(add: (actor: AuditActor) => Promise<{ id: string }>) {
      const rounds = Array.from({ length: ROUNDS }, async () => {
        const actor = { organisationId: await seedOrganisation(db), id: null, requestId: null };
        const { id } = await add(actor);
        expect(await deleteCourse(db, actor, id)).toBe('deleted');
        return { actor, id };
      });
      return Promise.all(rounds);
    }

    it.each(WAYS)('answers both of two clicks with it published: %s', async (_what, add) => {
      const all = await deletedOnes(add);
      const answers = await Promise.all(all.flatMap(({ actor }) => [add(actor), add(actor)]));
      expect(answers.filter(({ published }) => !published)).toEqual([]);
    });

    it.each(WAYS)('does not wait forever beside a delete: %s', async (_what, add) => {
      const all = await deletedOnes(add);
      const done = await Promise.all(
        all.flatMap(({ actor, id }) => [
          add(actor).then(() => 'added'),
          deleteCourse(db, actor, id),
        ]),
      );
      expect(new Set(done).difference(new Set(['added', 'deleted', 'not_found']))).toEqual(
        new Set(),
      );
    });
  },
);
