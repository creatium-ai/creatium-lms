import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseHandIns,
  ErrorBody,
  Gradebook,
  HandInForReview,
  ItemLaunchResponse,
  MyHandIns,
  MyOutline,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  expiresIn,
  giveCertificates,
  renew,
  seedCourse,
  seedItem,
  seedModule,
  seedUnit,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const CHANGES = { decision: 'revise', comment: 'Say how it ends.' };
const ACCEPT = { decision: 'accept', score: 90 };

let w: World;
let trainer: Actor;

beforeAll(async () => {
  w = await openWorld();
  trainer = await w.actor(['manager']);
});

afterAll(async () => {
  await w.close();
});

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];
const written = (text = 'I start with a story.', id: string = randomUUID()) => ({
  id,
  work: { format: 'text', text },
});

/** Someone who opened the assignment of a new course, with the addresses about it. */
async function opened(roles: Parameters<World['actor']>[0] = []) {
  const who = await w.actor(roles);
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, ASSIGNMENT_ITEM);
  const learner = { organisationId: w.org, userId: who.id, courseId };
  const [enrolment] = await w.db.insert(schema.enrolments).values(learner).returning();
  const launch = async () => {
    const launched = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    return ItemLaunchResponse.parse(launched.body);
  };
  const addressOf = ({ attempt }: ItemLaunchResponse) =>
    `/me/attempts/${attempt.attemptId}/hand-ins`;
  const first = await launch();
  const { content } = first;
  const mine = addressOf(first);
  const openAgain = async () => addressOf(await launch());
  const course = `/progress/courses/${courseId}/hand-ins`;
  return { who, courseId, content, mine, course, enrolment, openAgain };
}

/** The same, with work that waits. */
async function waiting(roles?: Parameters<World['actor']>[0]) {
  const lesson = await opened(roles);
  const sent = written();
  await lesson.who.call('post', lesson.mine, sent);
  return { ...lesson, sent, one: `${lesson.course}/${sent.id}` };
}

describe('handing in an assignment', () => {
  it('goes from work, to changes, to accepted, which completes the course', async () => {
    const { who, courseId, content, mine, course } = await opened();
    expect(content).toEqual({
      kind: 'assignment',
      instructions: ASSIGNMENT_ITEM.instructions,
      accepts: ['text', 'link'],
    });
    const first = written();
    const handedIn = await who.call('post', mine, first);
    expect(MyHandIns.parse(handedIn.body)).toMatchObject({
      canHandIn: false,
      items: [{ id: first.id, number: 1, review: null }],
    });

    const list = CourseHandIns.parse((await trainer.call('get', course)).body);
    expect(list).toMatchObject({ assignments: 1, items: [{ id: first.id, state: 'waiting' }] });
    const asked = await trainer.call('post', `${course}/${first.id}/review`, CHANGES);
    expect(HandInForReview.parse(asked.body)).toMatchObject({ canReview: false });

    const second = { id: randomUUID(), work: { format: 'link', url: 'https://example.org/talk' } };
    await who.call('post', mine, second);
    await trainer.call('post', `${course}/${second.id}/review`, ACCEPT);
    const now = MyHandIns.parse((await who.call('get', mine)).body);
    expect(now).toMatchObject({
      canHandIn: false,
      items: [
        { id: second.id, number: 2, review: { decision: 'accept', score: 90 } },
        { id: first.id, number: 1, review: { decision: 'revise', comment: CHANGES.comment } },
      ],
    });
    const outline = MyOutline.parse(
      (await who.call('get', `/me/courses/${courseId}/outline`)).body,
    );
    expect(outline).toMatchObject({ state: 'completed', itemCounts: { total: 1, completed: 1 } });
  });

  it('gives the next course when the work that is accepted finishes this one', async () => {
    const { who, courseId, one } = await waiting();
    const next = await seedCourse(w.db, w.org);
    const admin = await w.actor(['admin']);
    const target = { kind: 'course', afterCourseId: courseId };
    expect((await admin.call('post', `/courses/${next}/enrolment-rules`, { target })).status).toBe(
      201,
    );
    const isGiven = async () => (await who.call('get', `/me/courses/${next}`)).status;
    expect(await isGiven()).not.toBe(200);
    await trainer.call('post', `${one}/review`, ACCEPT);
    expect(await isGiven()).toBe(200);
  });

  it('is one version when it is sent twice, and never a second while one waits', async () => {
    const { who, mine } = await opened();
    const sent = written();
    const both = [await who.call('post', mine, sent), await who.call('post', mine, sent)];
    expect(both.map((res) => [res.status, MyHandIns.parse(res.body).items.length])).toEqual([
      [200, 1],
      [200, 1],
    ]);
    expect(codeOf(await who.call('post', mine, written('Another')))).toEqual([409, 'conflict']);
  });

  it('cannot be completed by the learner alone', async () => {
    const { who, mine } = await opened();
    const res = await who.call('post', mine.replace('/hand-ins', '/complete'));
    expect(codeOf(res)).toEqual([409, 'conflict']);
  });

  it.each([
    ['a script for an address', { format: 'link', url: 'javascript:alert(1)' }],
    ['only spaces', { format: 'text', text: '   ' }],
    ['what nobody can see', { format: 'text', text: '\u200b' }],
    ['half an emoji', { format: 'text', text: 'bad \ud800 end' }],
  ])('refuses %s', async (_what, work) => {
    const { who, mine } = await opened();
    const res = await who.call('post', mine, { id: randomUUID(), work });
    expect(codeOf(res)).toEqual([400, 'validation_failed']);
    expect(MyHandIns.parse((await who.call('get', mine)).body).items).toEqual([]);
  });
});

describe('who may open a hand-in', () => {
  it('is no other learner, not even of the same course and by its address', async () => {
    const { courseId, mine, one } = await waiting();
    const other = await w.actor();
    const joined = { organisationId: w.org, userId: other.id, courseId };
    await w.db.insert(schema.enrolments).values(joined);
    expect(codeOf(await other.call('get', mine))).toEqual([404, 'not_found']);
    expect(codeOf(await other.call('post', mine, written()))).toEqual([404, 'not_found']);
    expect(codeOf(await other.call('get', one))).toEqual([403, 'forbidden']);
    expect(codeOf(await other.call('post', `${one}/review`, ACCEPT))).toEqual([403, 'forbidden']);
  });

  it('is a manager of their own unit, and not of another', async () => {
    const { who, one, course } = await waiting();
    const units = [await seedUnit(w.db, w.org), await seedUnit(w.db, w.org)];
    const place = { organisationId: w.org, orgUnitId: units[0], userId: who.id };
    await w.db.insert(schema.orgUnitMembers).values(place);
    const [theirs, another] = await Promise.all(
      units.map(async (orgUnitId) => {
        const manager = await w.actor();
        const given = { organisationId: w.org, userId: manager.id, orgUnitId };
        await w.db.insert(schema.roleAssignments).values({ ...given, role: 'manager' as const });
        return manager;
      }),
    );
    expect(CourseHandIns.parse((await theirs.call('get', course)).body).items).toHaveLength(1);
    expect(codeOf(await another.call('get', one))).toEqual([404, 'not_found']);
    expect(codeOf(await another.call('post', `${one}/review`, ACCEPT))).toEqual([404, 'not_found']);
    expect((await theirs.call('post', `${one}/review`, ACCEPT)).status).toBe(200);
  });

  it('is an auditor, who only reads', async () => {
    const { one } = await waiting();
    const auditor = await w.actor(['auditor']);
    const read = await auditor.call('get', one);
    expect(HandInForReview.parse(read.body).canReview).toBe(false);
    expect(codeOf(await auditor.call('post', `${one}/review`, ACCEPT))).toEqual([403, 'forbidden']);
  });

  it.each(['manager', 'admin'] as const)('is a %s, who cannot answer their own', async (role) => {
    const { who, one, courseId } = await waiting([role]);
    const read = await who.call('get', one);
    expect(HandInForReview.parse(read.body).canReview).toBe(false);
    for (const answer of [ACCEPT, CHANGES]) {
      expect(codeOf(await who.call('post', `${one}/review`, answer))).toEqual([403, 'forbidden']);
    }
    const outline = await who.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body).state).not.toBe('completed');
    expect((await trainer.call('post', `${one}/review`, ACCEPT)).status).toBe(200);
  });

  it('is no longer the learner once they are taken off the course', async () => {
    const { who, courseId, mine, one } = await waiting();
    const admin = await w.actor(['admin']);
    await admin.call('delete', `/courses/${courseId}/enrolments/${who.id}`);
    expect(codeOf(await who.call('get', mine))).toEqual([403, 'not_enrolled']);
    expect((await trainer.call('get', one)).status).toBe(404);
    const kept = eq(schema.handIns.organisationId, w.org);
    expect((await w.db.select().from(schema.handIns).where(kept)).length).toBeGreaterThan(0);
  });
});

describe('answering a hand-in', () => {
  it('is refused to the second trainer, with words that say so', async () => {
    const { one } = await waiting();
    await trainer.call('post', `${one}/review`, CHANGES);
    const other = await w.actor(['manager']);
    const res = await other.call('post', `${one}/review`, ACCEPT);
    expect(codeOf(res)).toEqual([409, 'conflict']);
    expect(ErrorBody.parse(res.body).error.message).toContain('Someone else changed this');
  });

  it('never touches a version that was handed in since', async () => {
    const { who, mine, one, course } = await waiting();
    await trainer.call('post', `${one}/review`, CHANGES);
    const newer = written('With an ending.');
    await who.call('post', mine, newer);
    expect((await trainer.call('post', `${one}/review`, ACCEPT)).status).toBe(409);
    const now = await trainer.call('get', `${course}/${newer.id}`);
    expect(HandInForReview.parse(now.body)).toMatchObject({
      canReview: true,
      versions: [{ review: null }, { review: { decision: 'revise' } }],
    });
  });

  it.each([
    ['changes without a word', { decision: 'revise' }],
    ['a comment nobody can see', { decision: 'revise', comment: '\u200b' }],
    ['a score over 100', { decision: 'accept', score: 101 }],
  ])('refuses %s', async (_what, body) => {
    const { one } = await waiting();
    const res = await trainer.call('post', `${one}/review`, body);
    expect(codeOf(res)).toEqual([400, 'validation_failed']);
  });
});

describe('the score a trainer gives', () => {
  const inGradebook = async (courseId: string) => {
    const { body } = await trainer.call('get', `/progress/courses/${courseId}/gradebook`);
    return Gradebook.parse(body).items[0].scores;
  };

  it('is that of the lesson: so far while it has to change, and final once it is accepted', async () => {
    const { who, courseId, mine, one, course } = await waiting();
    expect(await inGradebook(courseId)).toEqual([]);
    await trainer.call('post', `${one}/review`, { ...CHANGES, score: 40 });
    expect(await inGradebook(courseId)).toMatchObject([{ scaled: 0.4, raw: 40, final: false }]);
    const newer = written('With an ending.');
    await who.call('post', mine, newer);
    await trainer.call('post', `${course}/${newer.id}/review`, ACCEPT);
    expect(await inGradebook(courseId)).toMatchObject([
      { scaled: 0.9, raw: 90, verdict: null, final: true },
    ]);
  });

  it('is none where the work was only accepted', async () => {
    const { courseId, one } = await waiting();
    await trainer.call('post', `${one}/review`, { decision: 'accept' });
    expect(await inGradebook(courseId)).toEqual([]);
  });

  it('stands after a renewal until the new round has a final one', async () => {
    const { who, courseId, one, course, enrolment, openAgain } = await waiting();
    await giveCertificates(w.db, enrolment);
    await trainer.call('post', `${one}/review`, ACCEPT);
    await expiresIn(w.db, enrolment, 20);
    expect(await renew(w.db, enrolment)).toMatchObject({ status: 'started' });
    expect(await inGradebook(courseId)).toMatchObject([{ raw: 90 }]);

    const mine = await openAgain();
    const newer = written('Another talk.');
    const handedIn = MyHandIns.parse((await who.call('post', mine, newer)).body);
    expect(handedIn.items.map(({ earlierRound }) => earlierRound)).toEqual([undefined, true]);
    const list = await trainer.call('get', `${course}?show=reviewed`);
    expect(CourseHandIns.parse(list.body).items).toMatchObject([{ earlierRound: true }]);
    expect(HandInForReview.parse((await trainer.call('get', one)).body).earlierRound).toBe(true);

    await trainer.call('post', `${course}/${newer.id}/review`, { ...CHANGES, score: 20 });
    expect(await inGradebook(courseId)).toMatchObject([{ raw: 90, final: true }]);
    const last = written('Another talk, better.');
    await who.call('post', mine, last);
    await trainer.call('post', `${course}/${last.id}/review`, { decision: 'accept', score: 60 });
    expect(await inGradebook(courseId)).toMatchObject([{ raw: 60, final: true }]);
  });
});
