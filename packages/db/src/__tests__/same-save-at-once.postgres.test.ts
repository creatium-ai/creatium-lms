import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveApp } from '../connectors/apps.js';
import { changeRuleDue } from '../enrolment-rules/index.js';
import {
  changeAssignmentDue,
  setPathCourses,
  updatePath,
  type DueValues,
} from '../learning-paths/index.js';
import { type PeopleActor } from '../people/types.js';
import { connectorApps } from '../schema.js';
import { seedCourse } from './course-seeds.js';
import { seedRule } from './enrolment-rules.js';
import { seedAssignment, seedPath } from './learning-paths.js';
import { auditAbout, policy, seedActor } from './people.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, type TestDb } from './test-db.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const WEEK: DueValues = { kind: 'relative', days: 7 };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two people who save the same at once', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;
  let admins: PeopleActor[];

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'same_save');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    org = await seedOrganisation(db);
    admins = [await seedActor(db, org, 'it_admin'), await seedActor(db, org, 'it_admin')];
  });

  /** Each round is a new thing, so its records are only of the two saves. */
  async function eachRound(
    round: () => Promise<{ about: string; save: (by: PeopleActor) => Promise<unknown> }>,
  ) {
    for (let done = 0; done < ROUNDS; done += 1) {
      const { about, save } = await round();
      const answers = await Promise.all(admins.map(save));
      expect(answers[0]).toEqual(answers[1]);
      expect(await auditAbout(db, about)).toHaveLength(1);
    }
  }

  it('leave one record of new path details', () =>
    eachRound(async () => {
      const about = await seedPath(db, org);
      return { about, save: (by) => updatePath(db, by, about, { title: 'Arrival' }) };
    }));

  it('leave one record of a new list of courses', async () => {
    const course = await seedCourse(db, org);
    const change = { courseIds: [course], mayEnrol: true };
    await eachRound(async () => {
      const about = await seedPath(db, org);
      const save = async (by: PeopleActor) =>
        (await setPathCourses(db, by, { ...change, pathId: about })).status;
      return { about, save };
    });
  });

  it('leave one record of an assignment’s new due date', () =>
    eachRound(async () => {
      const about = await seedPath(db, org);
      const assignmentId = await seedAssignment(db, org, about, {
        kind: 'person',
        userId: admins[0].id,
      });
      const change = { pathId: about, assignmentId, due: WEEK };
      const save = async (by: PeopleActor) => (await changeAssignmentDue(db, by, change)).status;
      return { about, save };
    }));

  it('leave one record of a rule’s new due date', () =>
    eachRound(async () => {
      const about = await seedCourse(db, org);
      const ruleId = await seedRule(db, org, about, { kind: 'organisation' });
      const change = { courseId: about, ruleId, due: WEEK };
      return { about, save: (by) => changeRuleDue(db, by, change) };
    }));

  it('leave one record of the ready-made app, also when there was none', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await db.delete(connectorApps);
      const app = { provider: 'google_drive', clientId: null };
      const save = (by: PeopleActor) => saveApp(db, by, policy('people'), app);
      expect(await Promise.all(admins.map(save))).toEqual(['saved', 'saved']);
      const [{ id }] = await db.select().from(connectorApps);
      expect(await auditAbout(db, id)).toHaveLength(1);
    }
  });
});
