import { beforeAll, describe, expect, it } from 'vitest';
import { testLaunchKey } from '../../../__tests__/launch-key.js';
import { farEnd, type FarEnd, type Signing } from '../../../__tests__/result-sender.js';
import { type LaunchKey } from '../launch-keys.js';
import { signLaunchPacket } from '../launch-signing.js';
import { resultSenders } from '../result-senders.js';
import { resultUrlOf } from '../result-url.js';
import { verifySignedResult } from '../signed-result.js';

const COACH = 'https://coach.example.test';
const launch = {
  attemptId: '11111111-1111-4111-8111-111111111111',
  launchId: '22222222-2222-4222-8222-222222222222',
};
const NOW = new Date();
const seconds = Math.floor(NOW.getTime() / 1000);

let key: LaunchKey;
let far: FarEnd;

beforeAll(async () => {
  ({ key } = await testLaunchKey());
  far = await farEnd(COACH);
});

const signing = (more: Partial<Signing> = {}): Signing => ({
  resultUrl: resultUrlOf(key, launch),
  launchId: launch.launchId,
  target: 'coach-7',
  score: 0.8,
  ...more,
});
const check = (result: string, senders = far.senders) =>
  verifySignedResult(result, { key, senders, launch, now: NOW });
const refused = (reason: string) => ({ ok: false, reason });

describe('a result the far end signed for this launch', () => {
  it.each([
    [0.8, 0.8],
    [0, 0],
    [null, null],
    [undefined, null],
  ])('with the score %o is taken', async (score, taken) => {
    const result = await far.sign(signing({ score }));
    expect(await check(result)).toEqual({
      ok: true,
      origin: COACH,
      target: 'coach-7',
      score: taken,
      signedAt: expect.any(Date) as Date,
    });
  });
});

describe('what a learner could try', () => {
  it('is refused when somebody else signed it in the coach’s name', async () => {
    const forger = await farEnd(COACH);
    expect(await check(await forger.sign(signing()))).toEqual(refused('bad_signature'));
  });

  it('is refused when it says nothing of when it ends', async () => {
    const endless = await far.sign(signing({ lifetime: null }));
    expect(await check(endless)).toEqual(refused('wrong_launch'));
  });

  it('is refused when nobody signed it', async () => {
    const [, claims] = (await far.sign(signing({ score: 1 }))).split('.');
    const none = Buffer.from('{"alg":"none","typ":"lms-result+jwt"}').toString('base64url');
    expect(await check(`${none}.${claims}.`)).toMatchObject({ ok: false });
    expect(await check('not a token')).toEqual(refused('malformed'));
  });

  it('is refused when the score of a good one was changed', async () => {
    const [header, claims, signature] = (await far.sign(signing({ score: 0.1 }))).split('.');
    const read = JSON.parse(Buffer.from(claims, 'base64url').toString()) as object;
    const better = Buffer.from(JSON.stringify({ ...read, score: 1 })).toString('base64url');
    const changed = `${header}.${better}.${signature}`;
    expect(await check(changed)).toEqual(refused('bad_signature'));
  });

  it('is refused when it is the launch’s own packet', async () => {
    const packet = await signLaunchPacket(key, {
      packet: {
        version: 1,
        item: { id: launch.attemptId, kind: 'coach' },
        attemptId: launch.launchId,
        resultUrl: resultUrlOf(key, launch),
        learner: {},
        weakSkills: [],
        issuedAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
      },
      audience: COACH,
      target: 'coach-7',
      now: NOW,
    });
    expect(await check(packet)).toEqual(refused('unknown_sender'));
  });

  it.each<[string, Partial<Signing>]>([
    ['another launch', { launchId: launch.attemptId }],
    ['another address', { resultUrl: 'https://lms.example.test/launch-results/a/b' }],
    ['another use', { typ: 'JWT' }],
  ])('is refused when it was signed for %s', async (_, more) => {
    expect(await check(await far.sign(signing(more)))).toEqual(refused('wrong_launch'));
  });
});

describe('a result that does not fit', () => {
  it.each<[string, Partial<Signing>]>([
    ['expired', { issuedAt: seconds - 600 }],
    ['malformed', { lifetime: 1200 }],
    ['malformed', { score: 80 }],
    ['malformed', { score: '1' }],
    ['malformed', { target: '' }],
    ['unknown_sender', { issuer: 'https://other.example.test' }],
  ])('is %s for %o', async (reason, more) => {
    expect(await check(await far.sign(signing(more)))).toEqual(refused(reason));
  });

  it('can be sent again when it was signed with a key the LMS has not read yet', async () => {
    const result = await far.sign(signing({ keyId: 'far-end-2' }));
    expect(await check(result)).toEqual(refused('unknown_key'));
  });

  it('can be sent again when the keys could not be read', async () => {
    const down = resultSenders({ LAUNCH_RESULT_SENDERS: COACH }, () =>
      Promise.reject(new TypeError('fetch failed')),
    );
    expect(await check(await far.sign(signing()), down)).toEqual(refused('keys_unavailable'));
  });
});
