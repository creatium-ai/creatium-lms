import { randomBytes } from 'node:crypto';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newPlatformKey } from '../platform-keys.js';
import { openToolWorld, startedLearner, type ToolWorld } from './launched-learner.js';

let w: ToolWorld;
let kid: string;

// What an install looks like after LTI_KEY_ENCRYPTION_KEY was given another value.
beforeAll(async () => {
  w = await openToolWorld();
  const sealedBefore = await newPlatformKey({ current: randomBytes(32) });
  kid = sealedBefore.kid;
  await w.db.insert(schema.ltiPlatformKeys).values(sealedBefore);
});

afterAll(async () => {
  await w.close();
});

describe('a launch whose signing key does not open', () => {
  it('answers the learner with a page that says what to do', async () => {
    const { login } = await startedLearner(w);
    const res = await w.tool.authenticate(login).sent;
    expect(res.status).toBe(500);
    expect(res.type).toBe('text/html');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain(
      'frame-ancestors https://web.example.test',
    );
    expect(res.text).toContain('tell your administrator');
    // Without it a phone shows the sentence at a third of its size.
    expect(res.text).toContain('width=device-width');
    expect(res.text).not.toMatch(/internal|KEY|error|<form/);
    expect(res.text).not.toContain(kid);
  });

  it('says why in one line of the log, with ids only', async () => {
    const { login, launchId } = await startedLearner(w);
    const before = w.logLines().length;
    await w.tool.authenticate(login).sent;
    const failed = w
      .logLines()
      .slice(before)
      // Every request has a line of its own, which is all that names its route.
      .filter((line) => !('route' in line));
    expect(failed).toEqual([
      {
        level: 50,
        time: expect.any(Number),
        service: 'api',
        reqId: expect.any(String),
        msg: 'lti launch failed',
        launchId,
        error: `platform key ${kid} does not open with LTI_KEY_ENCRYPTION_KEY or LTI_KEY_ENCRYPTION_KEY_PREVIOUS`,
        stack: expect.stringContaining('platform-keys'),
      },
    ]);
  });

  it('leaves the JSON of the endpoints that no browser opens as it was', async () => {
    const res = await w.tool.raw().get('/lti/line-items/x');
    expect([res.status, res.type]).toEqual([401, 'application/json']);
  });
});
