import { MySkillCourses, PersonSkillEvidence } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedSkill } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

let w: World;
let tree: Tree;
let author: Caller;
let learner: Caller;
let skill: string;
let course: string;
let unfinished: string;

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  author = await w.signedIn(tree.org, 'author');
});
afterAll(() => w.close());
beforeEach(async () => {
  learner = await w.signedIn(tree.org);
  await place(w.db, tree.org, tree.sales, learner.id);
  skill = await seedSkill(w.db, tree.org);
  course = await seedCourse(w.db, tree.org, { title: 'Price talks' });
  unfinished = await seedCourse(w.db, tree.org, { title: 'Closing' });
  const given = { organisationId: tree.org, userId: learner.id };
  await w.db.insert(schema.enrolments).values([
    { ...given, courseId: course },
    { ...given, courseId: unfinished },
  ]);
});

const path = (id: string) => `/courses/${id}/skills`;
const link = (id: string, was: string[] = []) =>
  w
    .as(author)
    .put(path(id))
    .send({ skillIds: [skill], was });
const mine = async (caller = learner) =>
  MySkillCourses.parse((await w.as(caller).get(`/me/skills/${skill}/courses`).expect(200)).body);
const evidence = (caller: Caller) =>
  w.as(caller).get(`/progress/people/${learner.id}/skill-evidence`);
const finish = () =>
  w.db
    .update(schema.enrolments)
    .set({ completedAt: new Date('2026-12-08T10:00:00Z') })
    .where(eq(schema.enrolments.courseId, course));

describe('linking courses to a skill', () => {
  it('shows the finished one as evidence and gives the learner no level', async () => {
    await link(course).expect(200, { skillIds: [skill] });
    await link(unfinished).expect(200);
    await finish();
    expect((await mine()).courses).toEqual([
      { id: course, title: 'Price talks', state: 'completed', completedOn: '2026-12-08' },
      { id: unfinished, title: 'Closing', state: 'not_started', completedOn: null },
    ]);
    const profile = await w.as(learner).get('/me/profile').expect(200);
    expect(profile.body).toMatchObject({ skills: [] });

    const manager = await w.signedIn(tree.org);
    await w.giveOver(tree.org, manager.id, tree.sales);
    const { courses } = PersonSkillEvidence.parse((await evidence(manager).expect(200)).body);
    expect(courses).toMatchObject([{ id: course, skills: [{ id: skill }] }]);
  });

  it('refuses an older edit and a skill that is not there', async () => {
    await link(course).expect(200);
    const stale = await w.as(author).put(path(course)).send({ skillIds: [], was: [] });
    expect(stale.status).toBe(409);
    const gone = { skillIds: [crypto.randomUUID()], was: [skill] };
    await w.as(author).put(path(course)).send(gone).expect(404);
    await w
      .as(author)
      .get(path(course))
      .expect(200, { skillIds: [skill] });
  });

  it('is for authors only, and a person’s evidence for who may read their progress', async () => {
    await w.as(learner).get(path(course)).expect(403);
    await w.as(learner).put(path(course)).send({ skillIds: [], was: [] }).expect(403);
    await evidence(learner).expect(403);
    await evidence(author).expect(403);
    const elsewhere = await w.signedIn(tree.org);
    await w.giveOver(tree.org, elsewhere.id, tree.support);
    await evidence(elsewhere).expect(404);
  });

  it('shows nobody the courses of somebody else', async () => {
    await link(course).expect(200);
    await finish();
    expect((await mine(await w.signedIn(tree.org))).courses).toEqual([]);
  });
});
