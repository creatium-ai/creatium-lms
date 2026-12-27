import { CourseModules, type LaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ageAttempt,
  hideItem,
  seedCourse,
  seedInModules,
  stored,
  VIDEO_CONTENT,
} from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { COMPLETED, seat, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  openPlayerWorld,
  play,
  playable,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

const LINK = { kind: 'link', url: 'https://example.test/page', completionRule: 'on_confirm' };
const LEARNED = [
  'attempt started',
  'lesson completed',
  'course completed',
  'course completed for people',
];

type Line = Record<string, unknown>;

let w: PlayerWorld;

beforeAll(async () => {
  w = await openPlayerWorld();
});

afterAll(async () => {
  await w.close();
});

const learned = (lines: Line[], courseId: string): Line[] =>
  lines.filter((line) => line.courseId === courseId && LEARNED.includes(line.msg as string));
const linesOf = (courseId: string) => learned(w.logLines(), courseId);
const messagesOf = (courseId: string) => linesOf(courseId).map(({ msg }) => msg);
const contentMessagesOf = (courseId: string) =>
  learned(w.contentLog, courseId).map(({ msg }) => msg);

async function enrolled(courseId: string): Promise<Actor> {
  const learner = await w.actor();
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId });
  return learner;
}

async function launch(learner: Actor, path: string) {
  const res = await learner.call('post', `/me/courses/${path}/launch`);
  expect(res.status).toBe(200);
  const { attempt, launchId } = res.body as Pick<LaunchResponse, 'attempt' | 'launchId'>;
  return { attemptId: attempt.attemptId, launchId };
}

const confirm = (learner: Actor, attemptId: string) =>
  learner.call('post', `/me/attempts/${attemptId}/complete`);

/** What a line holds beside what every line of a request has. */
const own = ({ level, time, service, reqId, ...line }: Line): Line => {
  expect([level, time, service, reqId]).toEqual([30, expect.any(Number), 'api', expect.anything()]);
  return line;
};

describe('what learning writes in the log', () => {
  it('is one line when a course is started and one when it is completed, with ids only', async () => {
    const courseId = await seedCourse(w.db, w.org, { completionRule: 'on_confirm' });
    const learner = await enrolled(courseId);
    const { attemptId } = await launch(learner, courseId);
    await launch(learner, courseId);
    expect((await confirm(learner, attemptId)).status).toBe(200);
    expect((await confirm(learner, attemptId)).status).toBe(200);
    await launch(learner, courseId);

    const ids = { organisationId: w.org, userId: learner.id, courseId, attemptId };
    expect(linesOf(courseId).map(own)).toEqual([
      { ...ids, msg: 'attempt started' },
      { ...ids, msg: 'course completed' },
    ]);
  });

  it('is one line for the video report that completes, and none for the others', async () => {
    const courseId = await seedCourse(w.db, w.org, { ...VIDEO_CONTENT, durationSeconds: 60 });
    const learner = await enrolled(courseId);
    const { attemptId, launchId } = await launch(learner, courseId);
    const report = async (watchedSeconds: number) => {
      await ageAttempt(w.db, attemptId, 90);
      const body = { launchId, watchedSeconds, positionSeconds: 1 };
      const res = await learner.call('post', `/me/attempts/${attemptId}/progress`, body);
      expect(res.status).toBe(200);
      expect(res.body).not.toHaveProperty('events');
    };
    await report(20);
    expect(messagesOf(courseId)).toEqual(['attempt started']);
    await report(60);
    await report(60);
    expect(messagesOf(courseId)).toEqual(['attempt started', 'course completed']);
  });

  it('is none for a part of a video played again, and one when the rest was seen', async () => {
    const courseId = await seedCourse(w.db, w.org, { ...VIDEO_CONTENT, durationSeconds: 60 });
    const learner = await enrolled(courseId);
    const { attemptId, launchId } = await launch(learner, courseId);
    const report = async (watchedSeconds: number, seen: [number, number][]) => {
      await ageAttempt(w.db, attemptId, 90);
      const body = { launchId, watchedSeconds, positionSeconds: 1, seen };
      const res = await learner.call('post', `/me/attempts/${attemptId}/progress`, body);
      expect(res.status).toBe(200);
      return (res.body as { progress: number }).progress;
    };
    const first = await report(30, [[0, 30]]);
    expect(await report(60, [[0, 30]])).toBe(first);
    expect(await report(120, [[0, 30]])).toBe(first);
    expect(messagesOf(courseId)).toEqual(['attempt started']);
    await report(150, [[30, 60]]);
    await report(180, [[30, 60]]);
    expect(messagesOf(courseId)).toEqual(['attempt started', 'course completed']);
  });

  it('names the lesson, and the course only with the last one', async () => {
    const created = await w.author.call('post', '/courses', { title: 'Safety' });
    const { id: courseId } = created.body as { id: string };
    const items = ['One', 'Two'].map((title) => ({ title, content: LINK }));
    const saved = await w.author.call('put', `/courses/${courseId}/modules`, {
      revision: 0,
      modules: [{ title: 'Part', items }],
    });
    const { modules, revision } = CourseModules.parse(saved.body);
    const [one, two] = modules[0].items.map(({ id }) => id);
    await w.author.call('post', `/courses/${courseId}/publish`);
    const learner = await enrolled(courseId);
    const early = await enrolled(courseId);

    const first = await launch(learner, `${courseId}/items/${one}`);
    await confirm(learner, first.attemptId);
    const second = await launch(learner, `${courseId}/items/${two}`);
    await confirm(learner, second.attemptId);
    await confirm(learner, second.attemptId);
    expect(linesOf(courseId).map(({ msg, itemId }) => [msg, itemId])).toEqual([
      ['attempt started', one],
      ['lesson completed', one],
      ['attempt started', two],
      ['lesson completed', two],
      ['course completed', undefined],
    ]);

    // Someone who did all that is left when the author takes a lesson out.
    await confirm(early, (await launch(early, `${courseId}/items/${one}`)).attemptId);
    const shorter = [{ id: modules[0].id, title: 'Part', items: [{ id: one, title: 'One' }] }];
    const body = { revision, modules: shorter };
    const res = await w.author.call('put', `/courses/${courseId}/modules`, body);
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('finished');
    expect(own(linesOf(courseId).at(-1) as Line)).toEqual({
      userId: w.author.id,
      organisationId: w.org,
      courseId,
      people: 1,
      msg: 'course completed for people',
    });
    await w.author.call('post', `/courses/${courseId}/publish`);
    expect(messagesOf(courseId).filter((msg) => msg === 'course completed for people')).toEqual([
      'course completed for people',
    ]);
  });

  it('is one line for everyone whom publishing finishes', async () => {
    const who = await seedInModules(w.db, w.org, [{}, {}]);
    const learner = await enrolled(who.courseId);
    const { attemptId } = await launch(learner, `${who.courseId}/items/${who.items[0]}`);
    await confirm(learner, attemptId);
    await hideItem(w.db, who.items[1]);
    const publish = () => w.author.call('post', `/courses/${who.courseId}/publish`);
    expect((await publish()).body).not.toHaveProperty('finished');
    await publish();
    expect(linesOf(who.courseId).filter(({ people }) => people !== undefined)).toMatchObject([
      { msg: 'course completed for people', people: 1, organisationId: w.org },
    ]);
  });

  it('comes from the content origin for a SCORM package, once', async () => {
    const at = await playable(w);
    const played = await play(at);
    await sessionOf(w, played);
    const done = { 'cmi.core.lesson_status': 'completed' };
    expect((await commit(w, played, 0, done)).status).toBe(200);
    expect((await commit(w, played, 0, done)).status).toBe(200);
    expect((await commit(w, played, 1, done, 'finish')).status).toBe(200);
    expect(messagesOf(at.courseId)).toEqual(['attempt started']);
    expect(contentMessagesOf(at.courseId)).toEqual(['course completed']);
    const [line] = learned(w.contentLog, at.courseId);
    expect(line).toEqual({
      level: 'info',
      msg: 'course completed',
      organisationId: w.org,
      userId: at.learner.id,
      courseId: at.courseId,
      attemptId: played.attemptId,
      reqId: expect.any(String),
    });
  });

  it('comes from the content origin for a cmi5 package, once', async () => {
    const at = await seat(w);
    const au = await start(w, at);
    await au.post(au.says('initialized'), au.says('completed', COMPLETED));
    await au.post(au.says('terminated', COMPLETED));
    await start(w, at);
    expect(messagesOf(at.courseId)).toEqual(['attempt started']);
    expect(contentMessagesOf(at.courseId)).toEqual(['course completed']);
    expect((await stored.course(w.db, at.courseId)).kind).toBe('cmi5');
  });
});
