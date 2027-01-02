import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  finishedAt,
  seedInModules,
  setOpening,
  type InModules,
} from '../../../__tests__/course-item-seeds.js';
import { seedGroup } from '../../../__tests__/groups.js';
import { ASSIGNMENT_ITEM, SCORM_ITEM } from '../../../__tests__/module-seeds.js';
import { judgeByAverage } from '../../../__tests__/pass-grade-seeds.js';
import { pollItem, pollOf } from '../../../__tests__/poll-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { courses, lessonMarks } from '../../../schema.js';
import { answerPoll } from '../../index.js';
import { launchItem } from '../../items/launch.js';
import { type OpeningCondition } from '../../items/opens-when.js';
import { seedPeers, standing } from '../../peer-reviews/__tests__/peer-seeds.js';
import { ACCEPT, REVISE, seedAssignment } from './assignment-seeds.js';

const NEXT_YEAR = { opensAt: new Date(Date.now() + 365 * 86_400_000) };
const CLOSED = { status: 'item_not_found' };
const after = (...conditions: OpeningCondition[]) => ({
  opensWhen: { match: 'all' as const, conditions },
});

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});

const launch = async (who: InModules, itemId: string) =>
  (await launchItem(t.db, { ...who, itemId })).status;
const mark = ({ id: enrolmentId, organisationId }: InModules, itemId: string) =>
  t.db
    .insert(lessonMarks)
    .values({ organisationId, enrolmentId, itemId, reason: 'Did it in the classroom' });

describe('a lesson that is closed to a learner', () => {
  it('takes no work, and shows none of it', async () => {
    const a = await seedAssignment(t.db, org);
    await setOpening(t.db, a.items[0], NEXT_YEAR);
    expect(await a.handIn()).toEqual(CLOSED);
    expect(await a.read()).toEqual(CLOSED);
    await setOpening(t.db, a.items[0]);
    expect(await a.handIn()).toMatchObject({ status: 'handed_in_now' });
  });

  it('still shows finished work, and takes no more of it', async () => {
    const a = await seedAssignment(t.db, org);
    await a.review(await a.handedIn(), { ...ACCEPT, score: 85 });
    await setOpening(t.db, a.items[0], NEXT_YEAR);
    expect(await a.read()).toMatchObject({ status: 'found', canHandIn: false });
    expect(await a.handIn()).toEqual(CLOSED);
  });

  it('gives nobody work to review, and takes no review', async () => {
    const { people, items } = await seedPeers(t.db, org, 2, 1);
    const [mine, theirs] = people;
    await mine.handIn();
    await theirs.handIn();
    const { id } = standing(await mine.take()).toReview ?? { id: '' };
    await setOpening(t.db, items[0], NEXT_YEAR);
    expect(await mine.send(id)).toEqual(CLOSED);
    expect(await theirs.take()).toEqual(CLOSED);
    await setOpening(t.db, items[0]);
    expect(await mine.send(id)).toMatchObject({ status: 'found' });
  });

  it('takes no answer to its poll, and its results are not read', async () => {
    const poll = pollOf({ withNames: true });
    const who = await seedInModules(t.db, org, [pollItem(poll)]);
    const opened = await launchItem(t.db, { ...who, itemId: who.items[0] });
    const attemptId = opened.status === 'launched' ? opened.attempt.id : '';
    const answer = () =>
      answerPoll(t.db, {
        ...{ organisationId: org, userId: who.userId, attemptId },
        ...{ optionIds: [poll.options[0].id], withNames: true },
      });
    await setOpening(t.db, who.items[0], NEXT_YEAR);
    expect(await answer()).toEqual(CLOSED);
    await setOpening(t.db, who.items[0]);
    expect(await answer()).toMatchObject({ status: 'ok', poll: { results: { answered: 1 } } });
    // Answered before, and closed again: neither another answer nor the results.
    await setOpening(t.db, who.items[0], NEXT_YEAR);
    expect(await answer()).toEqual(CLOSED);
    expect(await launch(who, who.items[0])).not.toBe('launched');
  });

  it.each(['assignment', 'poll'])('cannot be begun before another one: %s', async (kind) => {
    const item = kind === 'poll' ? pollItem(pollOf()) : ASSIGNMENT_ITEM;
    const who = await seedInModules(t.db, org, [{ ...SCORM_ITEM, title: 'First' }, item]);
    const [first, last] = who.items;
    await setOpening(t.db, last, after({ lesson: first, percent: 80 }));
    expect(await launch(who, last)).toBe('opens_after');
    await mark(who, first);
    expect(await launch(who, last)).toBe('launched');
  });
});

describe('a lesson that waits for an assignment', () => {
  it('opens once the work is accepted, and not when it is sent back', async () => {
    const a = await seedAssignment(t.db, org, ['Second']);
    const [work, next] = a.items;
    await setOpening(t.db, next, after({ lesson: work, percent: 80 }));
    await a.review(await a.handedIn(), { ...REVISE, score: 90 });
    expect(await launch(a, next)).toBe('opens_after');
    await a.review(await a.handedIn(), { ...ACCEPT, score: 85 });
    expect(await launch(a, next)).toBe('launched');
  });
});

describe('a course with a pass grade', () => {
  it('asks for no score in a lesson that is for other people', async () => {
    judgeByAverage();
    const a = await seedAssignment(t.db, org, ['For others']);
    const rules = { gradesEnabled: true, gradePassPercent: 70 };
    await t.db.update(courses).set(rules).where(eq(courses.id, a.courseId));
    const group = await seedGroup(t.db, org);
    await setOpening(t.db, a.items[1], { opensFor: { match: 'all', conditions: [{ group }] } });
    await a.review(await a.handedIn(), { ...ACCEPT, score: 85 });
    expect(await finishedAt(t.db, a.id)).not.toBeNull();
  });
});
