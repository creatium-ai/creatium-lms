import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseHandIns,
  ErrorBody,
  Gradebook,
  HandInForReview,
  ItemLaunchResponse,
  MyHandIns,
  MyOutline,
  type Role,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { peerItem, seedCourse, seedItem, seedModule } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const ANSWERS = [{ words: 'A clear start.' }, { points: 4 }];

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
const mineIn = ({ body }: { body: unknown }) => MyHandIns.parse(body);

/** Two people who handed in, where each reviews the other. */
async function pair(first: Role[] = []) {
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, peerItem(1));
  const handedIn = async (roles: Role[] = []) => {
    const who = await w.actor(roles);
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: w.org, userId: who.id, courseId });
    const opened = await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    const { attempt, content } = ItemLaunchResponse.parse(opened.body);
    const me = `/me/attempts/${attempt.attemptId}`;
    const id = randomUUID();
    const work = { format: 'text', text: 'I start with a story.' };
    await who.call('post', `${me}/hand-ins`, { id, work });
    const take = async () => mineIn(await who.call('post', `${me}/peer-reviews`));
    const send = async (reviewId = '', answers: object[] = ANSWERS) =>
      who.call('post', `${me}/peer-reviews/${reviewId}`, { answers });
    return { who, me, id, content, take, send };
  };
  const course = `/progress/courses/${courseId}`;
  return { courseId, course, ann: await handedIn(first), ben: await handedIn() };
}

describe('reviews of learners', () => {
  it('complete the course for both, with a score, and name nobody to a learner', async () => {
    const { courseId, course, ann, ben } = await pair();
    expect(ann.content).toMatchObject({ kind: 'assignment', peerReview: { reviews: 1 } });
    const taken = await ann.take();
    expect(taken.peer).toMatchObject({ next: 'review', asked: 1, given: 0, got: 0 });
    for (const secret of [ben.who.id, ben.id]) {
      expect(JSON.stringify(taken)).not.toContain(secret);
    }
    await ann.send(taken.peer?.toReview?.id);
    const theirs = await ben.take();
    expect(theirs.items[0].reviews).toMatchObject([
      { answers: [{ words: 'A clear start.' }, { points: 4 }] },
    ]);
    const done = mineIn(await ben.send(theirs.peer?.toReview?.id));
    expect(done.peer).toMatchObject({ next: 'done', given: 1, got: 1, toReview: null });
    for (const { who } of [ann, ben]) {
      const outline = await who.call('get', `/me/courses/${courseId}/outline`);
      expect(MyOutline.parse(outline.body).state).toBe('completed');
    }
    const { body } = await trainer.call('get', `${course}/gradebook`);
    expect(Gradebook.parse(body).items.map(({ scores }) => scores)).toMatchObject([
      [{ raw: 80, final: true }],
      [{ raw: 80, final: true }],
    ]);
    const list = await trainer.call('get', `${course}/hand-ins?show=reviewed`);
    expect(CourseHandIns.parse(list.body).items).toMatchObject([
      { state: 'reviewed', peer: { got: 1, asked: 1 } },
      { state: 'reviewed', peer: { got: 1, asked: 1 } },
    ]);
  });

  it('are sent only by who got the work, once, and with an answer to each question', async () => {
    const { ann, ben } = await pair();
    const id = (await ann.take()).peer?.toReview?.id;
    expect(codeOf(await ben.send(id))).toEqual([404, 'not_found']);
    expect(codeOf(await ann.send(id, [...ANSWERS].reverse()))).toEqual([409, 'conflict']);
    expect(codeOf(await ann.send(id, [{ words: ' ' }, { points: 9 }]))).toEqual([
      400,
      'validation_failed',
    ]);
    expect((await ann.send(id)).status).toBe(200);
    expect(codeOf(await ann.send(id, [{ words: 'Other' }, { points: 1 }]))).toEqual([
      409,
      'conflict',
    ]);
  });

  it('are seen with names, given and taken away by a trainer only', async () => {
    const { course, ann, ben } = await pair();
    const one = `${course}/hand-ins/${ann.id}`;
    const given = HandInForReview.parse((await trainer.call('post', `${one}/peer-reviews`)).body);
    const [review] = given.peer?.reviews ?? [];
    expect(review).toMatchObject({ reviewer: { id: ben.who.id }, sentAt: null, takenAway: false });
    const again = await trainer.call('post', `${one}/peer-reviews`);
    expect(codeOf(again)).toEqual([409, 'conflict']);
    await ben.send(review.id);

    const away = `${one}/peer-reviews/${review.id}/take-away`;
    const auditor = await w.actor(['auditor']);
    for (const who of [ann.who, ben.who, auditor]) {
      expect(codeOf(await who.call('post', away))).toEqual([403, 'forbidden']);
      expect(codeOf(await who.call('post', `${one}/peer-reviews`))).toEqual([403, 'forbidden']);
    }
    const seen = HandInForReview.parse((await auditor.call('get', one)).body);
    expect(seen.peer).toMatchObject({ canGive: false, canTakeAway: false });
    const taken = HandInForReview.parse((await trainer.call('post', away)).body);
    expect(taken.peer?.reviews).toMatchObject([{ takenAway: true }]);
    const mine = mineIn(await ann.who.call('get', `${ann.me}/hand-ins`));
    expect(mine.items[0]).not.toHaveProperty('reviews');
    expect(mine.peer).toMatchObject({ got: 0 });
  });

  it.each<Role>(['manager', 'auditor'])(
    'do not tell a learner who is also %s who reviewed their own work',
    async (role) => {
      const { course, ann, ben } = await pair([role]);
      await ben.send((await ben.take()).peer?.toReview?.id);
      const one = `${course}/hand-ins/${ann.id}`;
      const own = await ann.who.call('get', one);
      expect(HandInForReview.parse(own.body).peer).toMatchObject({
        reviews: [{ reviewer: null, sentAt: expect.any(String), answers: ANSWERS }],
        canTakeAway: false,
        canGive: false,
      });
      const theirs = await ann.who.call('get', `${ann.me}/hand-ins`);
      for (const { body } of [own, theirs]) {
        expect(JSON.stringify(body)).not.toContain(ben.who.id);
      }
      const seen = HandInForReview.parse((await trainer.call('get', one)).body);
      expect(seen.peer?.reviews).toMatchObject([{ reviewer: { id: ben.who.id } }]);
    },
  );
});
