import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBody, MeetingServerSettings } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type Fetch } from '../../lti/tool-fetch.js';
import { type Meetings, resealMeetingServers } from '../../modules/meetings/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const PATH = '/admin/meeting-server';
const SECRET = 'made-up-secret-0001';
const ADDRESS = 'https://meet.example.test/bigbluebutton';
const OTHER = 'https://rooms.example.test/bigbluebutton';
const installKey = randomBytes(32);
const send = vi.fn<Fetch>();
const meetings: Meetings = { status: 'ready', box: secretBox(installKey), fetch: send };
let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld({ meetings });
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.db.delete(schema.meetingServers);
  send.mockReset();
  send.mockImplementation(
    async () => new Response('<response><returncode>SUCCESS</returncode></response>'),
  );
  admin = await w.actor(['it_admin']);
});

const save = (more: object = {}, by = admin) =>
  by.call('put', PATH, { address: ADDRESS, secret: SECRET, ...more });
const check = (more: object = {}) =>
  admin.call('post', `${PATH}/check`, { address: ADDRESS, secret: SECRET, ...more });
const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];
const stored = async () => (await w.db.select().from(schema.meetingServers))[0];

describe('the meeting server of a company', () => {
  it('is saved, shown without its secret, and removed', async () => {
    const saved = await save({ address: `${ADDRESS}/api/` });
    expect(MeetingServerSettings.parse(saved.body)).toMatchObject({
      status: 'ready',
      server: { provider: 'bigbluebutton', address: ADDRESS, unreadable: false },
    });
    const row = await stored();
    for (const said of [saved.body, (await admin.call('get', PATH)).body, row, w.logLines()]) {
      expect(JSON.stringify(said)).not.toContain(SECRET);
    }
    expect(JSON.stringify(saved.body)).not.toContain(row.sealedKey);
    expect((await admin.call('delete', PATH)).body.server).toBeNull();
    expect(codeOf(await admin.call('delete', PATH))).toEqual([404, 'not_found']);
  });

  it('needs the secret again at another address', async () => {
    await save();
    const moved = { address: OTHER, secret: undefined };
    expect(codeOf(await save(moved))).toEqual([400, 'validation_failed']);
    expect(codeOf(await check(moved))).toEqual([400, 'validation_failed']);
    expect(send).not.toHaveBeenCalled();
    expect((await stored()).address).toBe(ADDRESS);
  });

  it('is not replaced by a page that is out of date', async () => {
    await save();
    expect(codeOf(await save({ seenChangedAt: 'none' }))).toEqual([409, 'conflict']);
    expect(codeOf(await check({ seenChangedAt: 'none' }))).toEqual([409, 'conflict']);
    expect(send).not.toHaveBeenCalled();
  });

  it('is for admins of the company only', async () => {
    await save();
    const author = await w.actor(['author', 'manager']);
    expect(codeOf(await author.call('get', PATH))).toEqual([403, 'forbidden']);
    expect(codeOf(await save({}, author))).toEqual([403, 'forbidden']);
    const other = await w.actor(['it_admin'], w.otherOrg);
    expect((await other.call('get', PATH)).body.server).toBeNull();
  });
});

describe('a check', () => {
  it('uses the saved secret at its own address, and says what is wrong', async () => {
    await save();
    expect((await check({ secret: undefined })).body).toEqual({ result: 'ok' });
    expect(String(send.mock.calls[0][0])).toContain(`${ADDRESS}/api/isMeetingRunning?`);
    send.mockImplementation(
      async () =>
        new Response(
          '<response><returncode>FAILED</returncode><messageKey>checksumError</messageKey></response>',
        ),
    );
    expect((await check()).body).toEqual({ result: 'secret_refused' });
    send.mockRejectedValue(new Error(`no way to ${ADDRESS}`));
    expect((await check()).body).toEqual({ result: 'unreachable' });
    const failures = w.logLines().filter(({ msg }) => msg === 'meeting server check failed');
    expect(failures.length).toBeGreaterThan(0);
    expect(JSON.stringify(failures)).not.toMatch(/example\.test|checksum=/);
  });

  it('is made ten times a minute for one company', async () => {
    const crowded = await openWorld({ meetings });
    try {
      const by = await crowded.actor(['it_admin']);
      const sent = { address: ADDRESS, secret: SECRET };
      const answers: number[] = [];
      for (let i = 0; i < 11; i += 1) {
        answers.push((await by.call('post', `${PATH}/check`, sent)).status);
      }
      expect(answers).toEqual([...Array<number>(10).fill(200), 429]);
    } finally {
      await crowded.close();
    }
  });
});

it('is sealed again once the install has another key', async () => {
  await save();
  const box = secretBox(randomBytes(32), installKey);
  const before = await stored();
  await resealMeetingServers(w.db, { ...meetings, box }, vi.fn());
  const after = await stored();
  expect(after.sealedWith).not.toBe(before.sealedWith);
  expect(after.changedAt).toEqual(before.changedAt);
});

it('takes no secret on an install that may not use one, and still lets one go', async () => {
  await save();
  const closed = await openWorld({ meetings: { ...meetings, status: 'internal_only' } });
  try {
    const by = await closed.actor(['it_admin']);
    expect(codeOf(await save({}, by))).toEqual([409, 'conflict']);
    await closed.db
      .insert(schema.meetingServers)
      .values({ ...(await stored()), organisationId: closed.org, changedBy: by.id });
    expect((await by.call('delete', PATH)).status).toBe(200);
    expect(
      await closed.db.$count(
        schema.meetingServers,
        eq(schema.meetingServers.organisationId, closed.org),
      ),
    ).toBe(0);
  } finally {
    await closed.close();
  }
});
