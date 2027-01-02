import {
  AnswerPollResponse,
  Course,
  CourseModules,
  ItemLaunchResponse,
  LessonReport,
  PollReport,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changedIn, everyRow } from '../../__tests__/every-row.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let manager: Actor;
beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
  manager = await w.actor(['manager']);
  await author.call('get', '/me');
});
afterAll(() => w.close());

const WORDS = ['Practice calls', 'A checklist, printed'];
const POLL = {
  kind: 'poll',
  question: 'What would help you most?',
  options: WORDS.map((text) => ({ text })),
};
const modulesOf = (item: object) => [{ title: 'Start', items: [{ title: 'Your say', ...item }] }];

async function made(changes: object = {}) {
  const { id } = Course.parse((await author.call('post', '/courses', { title: 'Calls' })).body);
  const path = `/courses/${id}`;
  const modules = modulesOf({ content: { ...POLL, ...changes } });
  const saved = await author.call('put', `${path}/modules`, { revision: 0, modules });
  expect([saved.status, saved.body.error]).toEqual([200, undefined]);
  const read = CourseModules.parse(saved.body);
  const [item] = read.modules[0].items;
  if (item.content?.kind !== 'poll') {
    throw new Error('the poll was not kept');
  }
  const { options } = item.content;
  return {
    id,
    path,
    itemId: item.id,
    moduleId: read.modules[0].id,
    options,
    content: item.content,
  };
}
type Made = Awaited<ReturnType<typeof made>>;

async function learnerOf({ id, path }: Made) {
  await author.call('post', `${path}/publish`, {});
  const learner = await w.actor();
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId: id });
  return learner;
}

/** Two other people who pick the first answer: too few to show without the one asked about. */
async function twoOthers(course: Made): Promise<void> {
  for (const learner of [await learnerOf(course), await learnerOf(course)]) {
    await answer(learner, course, 0);
  }
}

async function open(learner: Actor, { id, itemId }: Made) {
  const res = await learner.call('post', `/me/courses/${id}/items/${itemId}/launch`);
  expect(res.status).toBe(200);
  return ItemLaunchResponse.parse(res.body);
}

async function answer(learner: Actor, course: Made, picked: number, withNames = false) {
  const { attempt } = await open(learner, course);
  const optionIds = [course.options[picked].id];
  return learner.call('post', `/me/attempts/${attempt.attemptId}/poll`, { optionIds, withNames });
}

const reportPath = ({ id, itemId }: Made) => `/progress/courses/${id}/polls/${itemId}`;

describe('a poll in a course', () => {
  it('is answered, shown and changed by the learner', async () => {
    const course = await made();
    expect(course.content).toMatchObject({
      many: false,
      showResults: 'after_answer',
      withNames: false,
    });
    const learner = await learnerOf(course);
    expect((await open(learner, course)).poll).toEqual({ optionIds: [], results: null });
    const sent = AnswerPollResponse.parse((await answer(learner, course, 0)).body);
    expect(sent.attempt.completedAt).not.toBeNull();
    const none = { answered: 0, counts: [{ count: 0 }, { count: 0 }] };
    expect(sent.poll.results).toMatchObject(none);
    await answer(learner, course, 1);
    await twoOthers(course);
    expect((await open(learner, course)).poll).toMatchObject({
      optionIds: [course.options[1].id],
      results: { answered: 3, counts: [{ count: 2 }, { count: 1 }] },
    });
  });

  it('refuses an answer to a poll that is another one by now, and an empty one', async () => {
    const course = await made();
    const learner = await learnerOf(course);
    const refused = await answer(learner, course, 0, true);
    expect([refused.status, refused.body.error.code]).toEqual([409, 'conflict']);
    const { attempt } = await open(learner, course);
    const empty = { optionIds: [], withNames: false };
    const path = `/me/attempts/${attempt.attemptId}/poll`;
    expect((await learner.call('post', path, empty)).status).toBe(400);
    expect(attempt.completedAt).toBeNull();
  });

  it('keeps its answers and names as they are once somebody answered', async () => {
    const course = await made();
    await answer(await learnerOf(course), course, 0);
    const now = CourseModules.parse((await author.call('get', `${course.path}/modules`)).body);
    expect(now.modules[0].items[0].answered).toBe(true);
    const save = (content: object) =>
      author.call('put', `${course.path}/modules`, {
        revision: now.revision,
        wasPublished: true,
        modules: [
          {
            id: course.moduleId,
            title: 'Start',
            items: [{ id: course.itemId, title: 'Your say', content }],
          },
        ],
      });
    const [first, second] = course.options;
    const refused = await save({
      ...course.content,
      options: [{ ...first, text: 'Calls' }, second],
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.details).toMatchObject([{ path: 'poll' }]);
    const added = await save({ ...course.content, options: [first, second, { text: 'A coach' }] });
    expect(added.status).toBe(200);
  });
});

describe('the results of a poll', () => {
  it('say how many and never who, in the report, the file, the log and the audit log', async () => {
    const course = await made();
    const learner = await learnerOf(course);
    await answer(learner, course, 1);
    await twoOthers(course);
    const read = await manager.call('get', reportPath(course));
    expect(PollReport.parse(read.body)).toMatchObject({
      people: null,
      results: { answered: 3, counts: [{ count: 2 }, { count: 1 }] },
    });
    const file = await manager.call('get', `${reportPath(course)}/export`);
    expect(file.text.replace('\ufeff', '').trimEnd().split('\r\n')).toEqual([
      '"Answer","People","Share of people"',
      '"Practice calls","2","67%"',
      '"A checklist, printed","1","33%"',
    ]);
    const lessons = await manager.call('get', `/progress/courses/${course.id}/lessons`);
    expect(LessonReport.parse(lessons.body).items[0]).toMatchObject({ poll: true, finished: 3 });

    const picked = course.options[1].id;
    for (const said of [
      read.text.includes(learner.id),
      file.text.includes(learner.id),
      JSON.stringify(w.logLines()).includes(picked),
      JSON.stringify(await w.db.select().from(schema.auditEvents)).includes(picked),
    ]) {
      expect(said).toBe(false);
    }
  });

  it('give no number in the report, the file or the course before enough people answered', async () => {
    const course = await made();
    await twoOthers(course);
    const { results } = PollReport.parse((await manager.call('get', reportPath(course))).body);
    expect([results.answered, ...results.counts.map(({ count }) => count)]).toEqual([0, 0, 0]);
    const file = await manager.call('get', `${reportPath(course)}/export`);
    expect(file.text.replace('\ufeff', '').trimEnd()).toBe(
      '"Results show once enough people have answered."',
    );
    const lessons = await manager.call('get', `/progress/courses/${course.id}/lessons`);
    for (const { id, text } of course.options) {
      expect(lessons.text).not.toContain(id);
      expect(lessons.text).not.toContain(text);
    }
  });

  it('name everybody where learners were told so, and the file is written down', async () => {
    const course = await made({ withNames: true });
    const learner = await learnerOf(course);
    await answer(learner, course, 0, true);
    const { people } = PollReport.parse((await manager.call('get', reportPath(course))).body);
    expect(people).toMatchObject([{ userId: learner.id, optionIds: [course.options[0].id] }]);
    const file = await manager.call('get', `${reportPath(course)}/export`);
    expect(file.text).toContain('"Name","Answer"');
    expect(file.text).toContain('"Practice calls"');
    const events = await w.db.select().from(schema.auditEvents);
    expect(
      events.filter((one) => one.actorId === manager.id && one.targetId === course.id),
    ).toMatchObject([
      { action: 'course.learners_exported', details: { filter: 'all', rows: '1' } },
    ]);
  });

  it('are not there for a lesson of another kind, nor for whoever may not read progress', async () => {
    const course = await made();
    const other = { ...course, itemId: course.moduleId };
    expect((await manager.call('get', reportPath(other))).status).toBe(404);
    const learner = await learnerOf(course);
    expect((await learner.call('get', reportPath(course))).status).toBe(403);
  });
});

it('opens for its author, with nobody’s answers and nothing saved', async () => {
  const course = await made();
  await answer(await learnerOf(course), course, 0);
  const before = await everyRow(w);
  const res = await author.call('post', `${course.path}/preview/items/${course.itemId}/open`);
  expect(ItemLaunchResponse.parse(res.body)).toMatchObject({
    content: { kind: 'poll' },
    poll: { optionIds: [], results: null },
  });
  expect(changedIn(before, await everyRow(w))).toEqual([]);
});
