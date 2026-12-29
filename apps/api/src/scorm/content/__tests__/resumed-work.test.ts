import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  commit,
  openPlayerWorld,
  packageZip,
  play,
  playable,
  type PlayerWorld,
  sessionOf,
} from '../../__tests__/player-world.js';
import { manifest2004 } from '../../package/__tests__/packages.js';

let w: PlayerWorld;

beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

it('resumes at the bookmark when Suspend All was saved before the final request', async () => {
  const at = await playable(w, packageZip([], manifest2004()));
  const played = await play(at);
  await sessionOf(w, played);
  const pause = { 'cmi.location': 'quiz-3', 'adl.nav.request': 'suspendAll' };
  expect((await commit(w, played, 0, pause)).status).toBe(200);
  expect((await commit(w, played, 2, {}, 'finish')).status).toBe(200);
  const next = await sessionOf(w, await play(at));
  expect(next.body).toMatchObject({ stored: { location: 'quiz-3' } });
});

it('saves a new score without duplicating the learner comment repeated in a retry', async () => {
  const at = await playable(w);
  const played = await play(at);
  await sessionOf(w, played);
  const note = { 'cmi.comments': 'Check question 3.' };
  expect((await commit(w, played, 0, note)).status).toBe(200);
  const retry = { ...note, 'cmi.core.score.raw': '85' };
  expect((await commit(w, played, 0, retry)).status).toBe(200);
  const reloaded = await sessionOf(w, played);
  expect(reloaded.body).toMatchObject({
    stored: { comments: 'Check question 3.', score: { raw: '85' } },
  });
});
