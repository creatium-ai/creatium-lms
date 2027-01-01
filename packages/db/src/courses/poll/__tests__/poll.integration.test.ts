import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { deactivate, unnamed } from '../../../__tests__/course-seeds.js';
import { LINK_ITEM } from '../../../__tests__/module-seeds.js';
import { pollItem, pollOf } from '../../../__tests__/poll-seeds.js';
import { dayIn, expiresIn, giveCertificates, renew } from '../../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import {
  auditEvents,
  courseItems,
  enrolments,
  orgUnitMembers,
  pollAnswers,
  type PollJson,
} from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import {
  answerPoll,
  confirmCompletion,
  copyCourse,
  findCourseModules,
  findGradedCourse,
  findMyOutline,
  launchItem,
  lessonReport,
  markComplete,
  pollReport,
  pollStateOf,
  saveCourseModules,
} from '../../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

interface Asked extends InModules {
  poll: PollJson;
  itemId: string;
}

/** A course of a poll and a page elsewhere, with one learner in it. */
async function asked(changes: Partial<PollJson> = {}): Promise<Asked> {
  const poll = pollOf(changes);
  const who = await seedInModules(t.db, await seedOrganisation(t.db), [pollItem(poll), LINK_ITEM]);
  return { ...who, poll, itemId: who.items[0] };
}

async function open(who: Asked, userId = who.userId): Promise<string> {
  const launched = await launchItem(t.db, { ...who, userId });
  if (launched.status !== 'launched') {
    throw new Error(`not opened: ${launched.status}`);
  }
  return launched.attempt.id;
}

async function answer(who: Asked, picked: number[], userId = who.userId) {
  const attemptId = await open(who, userId);
  const { organisationId, poll } = who;
  const optionIds = picked.map((index) => poll.options[index].id);
  const { withNames } = poll;
  return answerPoll(t.db, { organisationId, userId, attemptId, optionIds, withNames });
}

async function another({ organisationId, courseId }: Asked): Promise<string> {
  const userId = await seedPerson(t.db, organisationId, { status: 'active' });
  await t.db.insert(enrolments).values({ organisationId, courseId, userId });
  return userId;
}

/** Other people who pick these, one after the other. */
async function others(who: Asked, ...picks: number[]): Promise<string[]> {
  const people: string[] = [];
  for (const pick of picks) {
    const userId = await another(who);
    await answer(who, [pick], userId);
    people.push(userId);
  }
  return people;
}

const reportOf = ({ organisationId, courseId, itemId }: Asked, units: 'all' | string[] = 'all') =>
  pollReport(t.db, { scope: { organisationId, units }, courseId, itemId, limit: 10 });

async function save(who: Asked, poll: PollJson) {
  const { organisationId, courseId, module, items } = who;
  const now = await findCourseModules(t.db, organisationId, courseId);
  const words = { description: null };
  const { title: _title, ...content } = pollItem(poll);
  return saveCourseModules(t.db, unnamed(organisationId), {
    courseId,
    revision: now?.revision ?? 0,
    modules: [
      {
        id: module.id,
        title: 'Practice',
        items: [
          { ...words, id: items[0], title: 'Poll', content },
          { ...words, id: items[1], title: 'Read' },
        ],
      },
    ],
  });
}

describe('an answer to a poll', () => {
  it('completes the lesson, shows the counts, and can be changed', async () => {
    const who = await asked();
    await others(who, 0, 0);
    const first = await answer(who, [0]);
    expect(first).toMatchObject({
      status: 'ok',
      attempt: { progress: 1, completedAt: expect.any(Date) },
      poll: { results: { answered: 3, counts: [{ count: 3 }, { count: 0 }] } },
    });
    const changed = await answer(who, [1]);
    expect(changed).toMatchObject({ poll: { optionIds: [who.poll.options[1].id] } });
    const mine = await findMyOutline(t.db, who);
    const modules = mine.status === 'found' ? mine.outline.modules : [];
    expect(modules[0]?.items.map(({ attempt }) => attempt?.completedAt ?? null)).toEqual([
      expect.any(Date),
      null,
    ]);
  });

  it('shows nothing of the others before it, or ever where the poll says so', async () => {
    const who = await asked({ showResults: 'never' });
    const open_ = await asked();
    await others(open_, 0, 0, 1);
    const place = { id: open_.itemId, organisationId: open_.organisationId };
    expect(await pollStateOf(t.db, place, open_.poll, await open(open_))).toEqual({
      optionIds: [],
      results: null,
    });
    await others(who, 0, 0, 1);
    expect(await answer(who, [0])).toMatchObject({ poll: { results: null } });
  });

  it('takes several only where that is allowed', async () => {
    expect(await answer(await asked(), [0, 1])).toEqual({ status: 'one_answer' });
    const several = await asked({ many: true, withNames: true });
    expect(await answer(several, [0, 1])).toMatchObject({
      poll: { results: { answered: 1, counts: [{ count: 1 }, { count: 1 }] } },
    });
  });

  it('is refused when the learner saw another poll, and then finishes nothing', async () => {
    const who = await asked();
    const attemptId = await open(who);
    const { organisationId, userId, poll } = who;
    const given = { organisationId, userId, attemptId, withNames: false };
    const [{ id }] = poll.options;
    expect(await answerPoll(t.db, { ...given, optionIds: [randomUUID()] })).toEqual({
      status: 'poll_changed',
    });
    expect(await answerPoll(t.db, { ...given, optionIds: [id], withNames: true })).toEqual({
      status: 'poll_changed',
    });
    expect(await confirmCompletion(t.db, given)).toEqual({ status: 'wrong_rule' });
    const lessons = await lessonReport(t.db, {
      scope: wholeOrganisation(organisationId),
      courseId: who.courseId,
    });
    expect(lessons?.map(({ finished, poll: hasPoll }) => [finished, hasPoll])).toEqual([
      [0, true],
      [0, undefined],
    ]);
  });

  it('is nobody else’s to give, in this company or another', async () => {
    const who = await asked();
    const attemptId = await open(who);
    const given = { attemptId, optionIds: [who.poll.options[0].id], withNames: false };
    const { organisationId, userId } = who;
    const otherUser = await another(who);
    const elsewhere = await seedOrganisation(t.db);
    for (const place of [
      { organisationId, userId: otherUser },
      { organisationId: elsewhere, userId },
    ]) {
      expect(await answerPoll(t.db, { ...given, ...place })).toEqual({ status: 'not_found' });
    }
  });

  it('stays as it was once access to the course ended', async () => {
    const who = await asked();
    await answer(who, [0]);
    const attemptId = await open(who);
    await t.db
      .update(enrolments)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(enrolments.id, who.id));
    const { organisationId, userId, poll } = who;
    const late = { organisationId, userId, attemptId, withNames: false };
    const [first, second] = poll.options;
    expect((await answerPoll(t.db, { ...late, optionIds: [second.id] })).status).not.toBe('ok');
    const [kept] = await t.db
      .select()
      .from(pollAnswers)
      .where(eq(pollAnswers.attemptId, attemptId));
    expect(kept.optionIds).toEqual([first.id]);
  });
});

describe('a poll without names', () => {
  const NOTHING = { answered: 0, counts: [{ count: 0 }, { count: 0 }] };

  it('gives no number to the learner or the trainer before three people answered', async () => {
    const who = await asked();
    await others(who, 1);
    expect(await answer(who, [0])).toMatchObject({ poll: { results: NOTHING } });
    expect((await reportOf(who))?.results).toMatchObject(NOTHING);
    await others(who, 1);
    const shown = { answered: 3, counts: [{ count: 1 }, { count: 2 }] };
    expect((await reportOf(who))?.results).toMatchObject(shown);
  });

  it('does not tell what one more person picked, or what one changed', async () => {
    const who = await asked();
    const [first, second] = await others(who, 0, 0, 1);
    const shown = { answered: 3, counts: [{ count: 2 }, { count: 1 }] };
    expect(await answer(who, [1])).toMatchObject({ poll: { results: shown } });
    await answer(who, [1], first);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    // Changed again and back, it is one person still.
    await answer(who, [0], first);
    await answer(who, [1], first);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    // Two who changed theirs could tell the answer of the one who is new.
    await answer(who, [1], second);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    await others(who, 0);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    // With the third new one, those that were changed are counted too.
    await others(who, 0);
    expect((await reportOf(who))?.results).toMatchObject({
      answered: 6,
      counts: [{ count: 2 }, { count: 4 }],
    });
  });

  it('leaves the counts alone while people only change their answers', async () => {
    const who = await asked();
    const people = await others(who, 0, 0, 0);
    for (const userId of people) {
      await answer(who, [1], userId);
    }
    expect((await reportOf(who))?.results).toMatchObject({
      answered: 3,
      counts: [{ count: 3 }, { count: 0 }],
    });
  });

  it('counts people who answer at the same moment one after the other', async () => {
    const who = await asked();
    const people = [who.userId, await another(who), await another(who)];
    await Promise.all(people.map((userId) => open(who, userId)));
    await Promise.all(people.map((userId) => answer(who, [0], userId)));
    expect((await reportOf(who))?.results.answered).toBe(3);
  });

  it('with names every answer is counted at once', async () => {
    const who = await asked({ withNames: true });
    expect(await answer(who, [0])).toMatchObject({ poll: { results: { answered: 1 } } });
    expect((await reportOf(who))?.results.answered).toBe(1);
  });
});

describe('changing a poll that people answered', () => {
  it('may add an answer and correct the question, and nothing they relied on', async () => {
    const who = await asked();
    const [first, second] = who.poll.options;
    const reworded = { ...who.poll, options: [{ ...first, text: 'Calls' }, second] };
    expect(await save(who, reworded)).toMatchObject({ status: 'saved' });
    expect(await save(who, who.poll)).toMatchObject({ status: 'saved' });
    await answer(who, [0]);

    const third = { id: randomUUID(), text: 'A coach' };
    for (const poll of [
      reworded,
      { ...who.poll, options: [first, third] },
      { ...who.poll, withNames: true },
    ]) {
      expect(await save(who, poll)).toEqual({ status: 'poll_answered' });
    }
    const more = { ...who.poll, question: 'What helps?', options: [first, second, third] };
    expect(await save(who, more)).toMatchObject({ status: 'saved' });
    const course = await findCourseModules(t.db, who.organisationId, who.courseId);
    expect(course?.modules[0].items[0]).toMatchObject({ answered: true, poll: more });
    expect(course?.modules[0].items[1].answered).toBe(false);
  });
});

describe('what a trainer sees of a poll', () => {
  it('is counts and nobody’s answer without names, whoever asks, also in the audit log', async () => {
    const who = await asked();
    const [other] = await others(who, 1, 1);
    await answer(who, [0]);
    const team = await seedUnit(t.db, who.organisationId);
    const { organisationId } = who;
    await t.db
      .insert(orgUnitMembers)
      .values({ organisationId, userId: who.userId, orgUnitId: team });
    const all = await reportOf(who);
    expect(all).toMatchObject({
      people: null,
      results: { answered: 3, counts: [{ count: 1 }, { count: 2 }] },
    });
    // Of one team, or once somebody left, other counts would tell what one person picked.
    expect(await reportOf(who, [team])).toEqual(all);
    await deactivate(t.db, other);
    expect(await reportOf(who)).toEqual(all);

    const audited = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, organisationId));
    const said = JSON.stringify(audited);
    expect(
      who.poll.options.filter(({ id, text }) => said.includes(id) || said.includes(text)),
    ).toEqual([]);
  });

  it('is who picked what with names, of the people the reader may see', async () => {
    const who = await asked({ withNames: true });
    const other = await another(who);
    await answer(who, [0]);
    await answer(who, [1], other);
    const team = await seedUnit(t.db, who.organisationId);
    const { organisationId, userId, poll } = who;
    await t.db.insert(orgUnitMembers).values({ organisationId, userId, orgUnitId: team });
    expect((await reportOf(who))?.people?.map((one) => one.userId).sort()).toEqual(
      [userId, other].sort(),
    );
    expect((await reportOf(who, [team]))?.people).toMatchObject([
      { userId, optionIds: [poll.options[0].id] },
    ]);
  });

  it('is nothing for another company, another lesson or a team without the course', async () => {
    const who = await asked();
    const elsewhere = { ...who, organisationId: await seedOrganisation(t.db) };
    const empty = await seedUnit(t.db, who.organisationId);
    expect(await reportOf(elsewhere)).toBeUndefined();
    expect(await reportOf({ ...who, itemId: who.items[1] })).toBeUndefined();
    expect(await reportOf(who, [empty])).toBeUndefined();
  });
});

describe('a poll that is hidden', () => {
  it('cannot be opened or answered, and keeps its results for the trainer', async () => {
    const who = await asked();
    await others(who, 0, 0, 1);
    const before = await reportOf(who);
    const attemptId = await open(who);
    await t.db.update(courseItems).set({ hidden: true }).where(eq(courseItems.id, who.itemId));
    expect(await launchItem(t.db, who)).toEqual({ status: 'item_not_found' });
    const { organisationId, userId, poll } = who;
    const late = { organisationId, userId, attemptId, withNames: false };
    expect(await answerPoll(t.db, { ...late, optionIds: [poll.options[1].id] })).toEqual({
      status: 'item_not_found',
    });
    expect(before?.results.answered).toBe(3);
    expect(await reportOf(who)).toEqual(before);
  });
});

describe('a poll in a course that is renewed', () => {
  /** Finishes the course, whose certificate then runs out, and begins it again. */
  async function renewed(who: Asked): Promise<void> {
    await giveCertificates(t.db, who);
    const { organisationId, userId, items } = who;
    const launched = await launchItem(t.db, { ...who, itemId: items[1] });
    const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
    await confirmCompletion(t.db, { organisationId, userId, attemptId });
    await expiresIn(t.db, who, 10);
    expect(await renew(t.db, who)).toMatchObject({ status: 'started' });
  }

  it('asks again, and the report counts each person once, by the newest answer', async () => {
    const who = await asked({ withNames: true });
    const old = await open(who);
    await answer(who, [0]);
    await renewed(who);
    const [first, second] = who.poll.options;
    // The answer from before stands until there is a new one.
    expect(await reportOf(who)).toMatchObject({
      results: { answered: 1 },
      people: [{ userId: who.userId, optionIds: [first.id] }],
    });
    const again = await open(who);
    const place = { id: who.itemId, organisationId: who.organisationId };
    expect(await pollStateOf(t.db, place, who.poll, again)).toEqual({
      optionIds: [],
      results: null,
    });
    const { organisationId, userId } = who;
    const late = { organisationId, userId, attemptId: old, withNames: true };
    expect(await answerPoll(t.db, { ...late, optionIds: [second.id] })).toEqual({
      status: 'superseded',
    });
    expect(await answer(who, [1])).toMatchObject({ attempt: { completedAt: expect.any(Date) } });
    expect(await reportOf(who)).toMatchObject({
      results: { answered: 1, counts: [{ count: 0 }, { count: 1 }] },
      people: [{ userId: who.userId, optionIds: [second.id] }],
    });
  });

  it('does not tell without names what the one who renews picks now or picked before', async () => {
    const who = await asked();
    await answer(who, [0]);
    await others(who, 0, 1);
    const shown = { answered: 3, counts: [{ count: 2 }, { count: 1 }] };
    await renewed(who);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    const course = await findCourseModules(t.db, who.organisationId, who.courseId);
    expect(course?.modules[0].items[0].answered).toBe(true);
    await answer(who, [1]);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    // Theirs was counted before, so it is a change and no first answer.
    await others(who, 1, 1);
    expect((await reportOf(who))?.results).toMatchObject(shown);
    await others(who, 1);
    expect((await reportOf(who))?.results).toMatchObject({
      answered: 6,
      counts: [{ count: 1 }, { count: 5 }],
    });
  });
});

it('is not answered by marking somebody as having completed the course', async () => {
  const who = await asked({ withNames: true });
  const { courseId, userId, organisationId } = who;
  const mark = { courseId, userId, day: dayIn(-1), reason: 'Took it in class' };
  expect(await markComplete(t.db, unnamed(organisationId), mark)).toMatchObject({
    status: 'marked',
  });
  expect(await reportOf(who)).toMatchObject({ results: { answered: 0 }, people: [] });
  expect(await answer(who, [0])).toMatchObject({ poll: { results: { answered: 1 } } });
});

it('has no place in the grade of its course', async () => {
  const who = await asked();
  await answer(who, [0]);
  const scope = wholeOrganisation(who.organisationId);
  expect(await findGradedCourse(t.db, scope, who.courseId)).toMatchObject({ lessons: [] });
});

it('is copied with its course and without the answers', async () => {
  const who = await asked();
  await others(who, 0, 0, 1);
  const copy = await copyCourse(t.db, unnamed(who.organisationId), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw new Error('there was no course to copy');
  }
  const course = await findCourseModules(t.db, who.organisationId, copy.course.id);
  const [item] = course?.modules[0].items ?? [];
  expect(item).toMatchObject({ kind: 'poll', poll: who.poll });
  expect(item.answered).toBe(false);
  expect(await reportOf({ ...who, courseId: copy.course.id, itemId: item.id })).toMatchObject({
    results: { answered: 0 },
  });
});
