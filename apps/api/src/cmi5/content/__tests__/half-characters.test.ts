import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import { COMPLETED, seat, start } from '../../__tests__/cmi5-world.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

const STATE = 'activities/state';
/** Content can cut its own data in the middle of an emoji. The learner cannot mend that. */
const HALF = 'bad \ud83d end';

describe('half a character from cmi5 content', () => {
  it('is kept in a statement as it was sent, which counts and can be sent again', async () => {
    const au = await start(w, await seat(w));
    const answer = { ...COMPLETED, response: HALF, extensions: { 'https://a.example/b': HALF } };
    expect((await au.post(au.says('initialized'))).status).toBe(200);
    const done = au.says('completed', answer);
    expect((await au.post(done)).status).toBe(200);
    expect((await au.post(done)).status).toBe(200);
    const read = await au.send('get', 'statements', { query: { statementId: done.id } });
    expect(read.body).toMatchObject({ result: answer });
  });

  it('is kept in a document as it was sent, also when one is put over another', async () => {
    const au = await start(w, await seat(w));
    const query = au.state('progress');
    expect((await au.send('put', STATE, { query, body: { note: HALF } })).status).toBe(204);
    expect((await au.send('post', STATE, { query, body: { [HALF]: 2 } })).status).toBe(204);
    expect((await au.send('get', STATE, { query })).body).toEqual({ note: HALF, [HALF]: 2 });
  });
});
