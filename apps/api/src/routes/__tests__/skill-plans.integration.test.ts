import { ErrorBody, PersonSkillPlans, SkillPlanAnswer } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedSkill } from '@open-lms/db/testing';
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
let learner: Caller;
let manager: Caller;
let skill: string;

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
});
afterAll(() => w.close());
beforeEach(async () => {
  learner = await w.signedIn(tree.org);
  await place(w.db, tree.org, tree.sales, learner.id);
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  skill = await seedSkill(w.db, tree.org);
  await w.db.insert(schema.learnerSkillLevels).values({
    organisationId: tree.org,
    userId: learner.id,
    skillId: skill,
    level: 2,
    source: 'manual',
  });
});

const mine = () => `/me/skills/${skill}/plan`;
const list = () => `/progress/people/${learner.id}/skill-plans`;
const theirs = () => `${list()}/${skill}`;
const planOf = (body: unknown) => SkillPlanAnswer.parse(body).plan;
const detailsOf = (body: unknown) => ErrorBody.parse(body).error.details;
const offer = (targetLevel: number, revision = 0) => ({ step: 'target', revision, targetLevel });

describe('agreeing on a skill plan', () => {
  it('lets both sides offer, agree and write, and leaves the level alone', async () => {
    await w.as(learner).get(mine()).expect(200, { plan: null });
    const made = await w.as(manager).post(theirs()).send(offer(4)).expect(200);
    expect(planOf(made.body)).toMatchObject({ state: 'offered', offeredBy: 'reviewer', level: 2 });
    await w.as(learner).post(mine()).send({ step: 'agree', revision: 1 }).expect(200);
    const note = { step: 'note', revision: 2, note: 'Led a price talk' };
    await w.as(learner).post(mine()).send(note).expect(200);

    const plan = planOf((await w.as(manager).get(theirs()).expect(200)).body);
    expect(plan).toMatchObject({ state: 'agreed', targetLevel: 4, level: 2, revision: 3 });
    expect(plan?.entries[0]).toMatchObject({
      by: 'learner',
      note: 'Led a price talk',
      courses: [],
    });
    const plans = PersonSkillPlans.parse((await w.as(manager).get(list()).expect(200)).body);
    expect(plans).toMatchObject({ plans: [{ skill: { id: skill } }], skills: [], canChange: true });
  });

  it('says why a step is refused', async () => {
    await w.as(learner).post(mine()).send(offer(4)).expect(200);
    const stale = await w.as(manager).post(theirs()).send(offer(5)).expect(409);
    expect(detailsOf(stale.body)).toMatchObject([{ path: 'body.revision' }]);
    const agree = { step: 'agree', revision: 1 };
    const own = await w.as(learner).post(mine()).send(agree).expect(409);
    expect(detailsOf(own.body)).toMatchObject([{ path: 'body.step' }]);
    await w.as(learner).post(mine()).send({ step: 'end', revision: 1 }).expect(400);
  });

  it('is closed to everybody who does not review the person', async () => {
    await w.as(learner).get(list()).expect(403);
    await w.as(learner).post(theirs()).send(offer(4)).expect(403);
    const elsewhere = await w.signedIn(tree.org);
    await w.giveOver(tree.org, elsewhere.id, tree.support);
    await w.as(elsewhere).get(list()).expect(404);
    await w.as(elsewhere).get(theirs()).expect(404);
    await w.as(elsewhere).post(theirs()).send(offer(4)).expect(404);
  });

  it('offers an auditor who also leads a team a change for that team only', async () => {
    const auditor = await w.signedIn(tree.org, 'auditor');
    await w.giveOver(tree.org, auditor.id, tree.support);
    const other = await w.as(auditor).get(list()).expect(200);
    expect(other.body).toMatchObject({ skills: [{ id: skill }], canChange: false });
    await w.as(auditor).post(theirs()).send(offer(4)).expect(404);

    await w.giveOver(tree.org, auditor.id, tree.sales);
    const own = await w.as(auditor).get(list()).expect(200);
    expect(own.body).toMatchObject({ canChange: true });
    await w.as(auditor).post(theirs()).send(offer(4)).expect(200);
  });

  it('lets an auditor read and nobody review themselves', async () => {
    const auditor = await w.signedIn(tree.org, 'auditor');
    const seen = await w.as(auditor).get(list()).expect(200);
    expect(seen.body).toMatchObject({ canChange: false });
    await w.as(auditor).post(theirs()).send(offer(4)).expect(403);

    const admin = await w.signedIn(tree.org, 'it_admin');
    const own = `/progress/people/${admin.id}/skill-plans`;
    expect((await w.as(admin).get(own).expect(200)).body).toMatchObject({ canChange: false });
    await w.as(admin).post(`${own}/${skill}`).send(offer(4)).expect(403);
  });
});
