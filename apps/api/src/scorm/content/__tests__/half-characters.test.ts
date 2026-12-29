import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  commit,
  openPlayerWorld,
  play,
  playable,
  sessionOf,
  type PlayerWorld,
} from '../../__tests__/player-world.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

/** Content can cut its own data in the middle of an emoji. The learner cannot mend that. */
const SAVED = 'page=4;note=bad \ud83d end';

it('keeps what a SCORM package saves as it was sent, also with half a character', async () => {
  const at = await playable(w);
  const played = await play(at);
  await sessionOf(w, played);
  const values = { 'cmi.suspend_data': SAVED, 'cmi.core.exit': 'suspend' };
  expect(await commit(w, played, 0, values, 'finish')).toMatchObject({
    status: 200,
    body: { applied: 2, finished: true },
  });
  const later = await sessionOf(w, await play(at));
  expect(later.status).toBe(200);
  expect(later.body).toMatchObject({ stored: { suspendData: SAVED } });
  const exported = await (
    await w.actor(['admin'])
  ).call('get', `/people/${at.learner.id}/data-export`);
  expect(exported.status).toBe(200);
});
