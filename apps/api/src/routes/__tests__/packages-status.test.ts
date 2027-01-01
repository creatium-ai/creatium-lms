import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type World } from '../../__tests__/world.js';
import { openPlayerWorld, type PlayerWorld } from '../../scorm/__tests__/player-world.js';

const STATUS = '/packages/status';

let on: PlayerWorld;
let off: World;
beforeAll(async () => {
  [on, off] = await Promise.all([openPlayerWorld(), openWorld()]);
});
afterAll(() => Promise.all([on.close(), off.close()]));

describe('GET /packages/status', () => {
  it('says whether this server takes packages, and nothing else', async () => {
    const author = await off.actor(['author']);
    expect((await on.author.call('get', STATUS)).body).toEqual({
      configured: true,
      library: false,
    });
    expect((await author.call('get', STATUS)).body).toEqual({ configured: false, library: false });
  });

  it('answers 403 to someone who may not make courses, and 401 without a token', async () => {
    const [learner, manager] = [await off.actor(), await off.actor(['manager'])];
    expect((await learner.call('get', STATUS)).status).toBe(403);
    expect((await manager.call('get', STATUS)).status).toBe(403);
    expect((await request(off.server).get(STATUS)).status).toBe(401);
  });
});
