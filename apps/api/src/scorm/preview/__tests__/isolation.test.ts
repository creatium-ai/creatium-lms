import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../../__tests__/world.js';
import { changedIn, everyRow } from '../../../__tests__/every-row.js';
import {
  commit,
  play,
  playable,
  type PlayerWorld,
  sessionOf,
} from '../../__tests__/player-world.js';
import { openPreviewWorld, preview } from './preview-world.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPreviewWorld();
});
afterAll(() => w.close());

function readProgress(manager: Actor, learner: Actor, courseId: string) {
  return Promise.all([
    learner.call('get', `/me/courses/${courseId}/outline`),
    manager.call('get', `/progress/courses/${courseId}/learners`),
    manager.call('get', `/progress/people/${learner.id}/courses`),
  ]);
}

async function finishPreview(courseId: string): Promise<void> {
  const opened = await preview(w, courseId);
  expect((await sessionOf(w, opened)).body).toMatchObject({ stored: null, finished: false });
  const ended = await commit(
    w,
    opened,
    0,
    {
      'cmi.core.lesson_status': 'passed',
      'cmi.core.score.raw': '99',
      'cmi.suspend_data': 'Preview checkpoint',
    },
    'finish',
  );
  expect([ended.status, ended.body]).toMatchObject([200, { completed: false, finished: true }]);

  const reopened = await preview(w, courseId);
  expect(reopened.attemptId).not.toBe(opened.attemptId);
  expect((await sessionOf(w, reopened)).body).toMatchObject({
    stored: null,
    finished: false,
    page: 1,
  });
}

const unfinished = { completedAt: null, scores: [{ raw: 25, final: false }] };
const completed = { completedAt: expect.any(String), scores: [{ raw: 83, final: true }] };

it('keeps learner progress and both reports intact across a preview finish and relaunch', async () => {
  const { courseId, learner } = await playable(w);
  const manager = await w.actor(['manager']);
  const playing = await play({ courseId, learner });
  await sessionOf(w, playing);
  const saved = await commit(w, playing, 0, {
    'cmi.core.lesson_status': 'incomplete',
    'cmi.core.score.raw': '25',
    'cmi.suspend_data': 'Learner checkpoint',
  });
  expect(saved.status).toBe(200);
  const read = () => readProgress(manager, learner, courseId);
  const before = await read();
  expect(before.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(before.slice(1).map(({ body }) => body.items)).toMatchObject([[unfinished], [unfinished]]);
  const tables = await everyRow(w);

  await finishPreview(courseId);

  expect(changedIn(tables, await everyRow(w))).toEqual([]);
  expect((await read()).map(({ body }) => body)).toEqual(before.map(({ body }) => body));
  const finished = await commit(
    w,
    playing,
    3,
    { 'cmi.core.lesson_status': 'passed', 'cmi.core.score.raw': '83' },
    'finish',
  );
  expect(finished.status).toBe(200);
  expect((await read()).slice(1).map(({ body }) => body.items)).toMatchObject([
    [completed],
    [completed],
  ]);
});
