import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { type Fetch } from '../../../lti/tool-fetch.js';
import { bigBlueButton } from '../bigbluebutton.js';
import { type MeetingServer, type Room } from '../provider.js';

const SECRET = 'made-up-secret';
const ADDRESS = 'https://meet.example.test/bigbluebutton';
const room = (more: Partial<Room> = {}): Room => ({
  id: 'lms-1',
  name: 'Safety at work',
  closesAt: new Date(Date.now() + 90 * 60_000),
  ...more,
});
const MADE = '<response><returncode>SUCCESS</returncode><createTime>1700</createTime></response>';
const failed = (key: string) =>
  `<response><returncode>FAILED</returncode><messageKey>${key}</messageKey></response>`;

function serverThat(answer: () => Promise<Response> | Response) {
  const send = vi.fn<Fetch>(async () => answer());
  const server: MeetingServer = { address: ADDRESS, secret: SECRET, fetch: send };
  return { send, server, sent: (call = 0) => new URL(send.mock.calls[call][0] as string) };
}
const answers = (xml: string) => serverThat(() => new Response(xml));

/** As the server checks it: over the call, all before the checksum, and the secret. */
function isSigned(url: URL): boolean {
  const call = url.pathname.split('/').at(-1);
  const [asked, checksum] = url.search.slice(1).split('&checksum=');
  return createHash('sha256').update(`${call}${asked}${SECRET}`).digest('hex') === checksum;
}

describe('opening a room', () => {
  it('signs every call, never sends the secret, and turns recording off', async () => {
    const { server, sent } = answers(MADE);
    const addressFor = await bigBlueButton.open(server, room());
    const made = sent();
    const joined = new URL(addressFor({ name: 'Ada Example', moderates: true }));
    expect([made.pathname, joined.pathname]).toEqual([
      '/bigbluebutton/api/create',
      '/bigbluebutton/api/join',
    ]);
    expect([isSigned(made), isSigned(joined)]).toEqual([true, true]);
    expect(`${made.href}${joined.href}`).not.toContain(SECRET);
    expect(Object.fromEntries(made.searchParams)).toMatchObject({
      record: 'false',
      autoStartRecording: 'false',
      allowStartStopRecording: 'false',
      duration: '90',
    });
  });

  it('tells the server a name and a role, and nothing else of a person', async () => {
    const addressFor = await bigBlueButton.open(answers(MADE).server, room());
    const asked = (moderates: boolean) =>
      Object.fromEntries(new URL(addressFor({ name: 'A & B=c', moderates })).searchParams);
    expect(asked(false)).toEqual({
      meetingID: 'lms-1',
      fullName: 'A & B=c',
      role: 'VIEWER',
      createTime: '1700',
      checksum: expect.any(String),
    });
    expect(asked(true).role).toBe('MODERATOR');
  });

  it('asks the same each time, and goes into a room that is there already', async () => {
    const { server, sent } = answers(MADE);
    await bigBlueButton.open(server, room());
    await bigBlueButton.open(server, room());
    for (const password of ['attendeePW', 'moderatorPW']) {
      expect(sent(0).searchParams.get(password)).toBe(sent(1).searchParams.get(password));
    }
    expect(sent().searchParams.get('attendeePW')).not.toBe(sent().searchParams.get('moderatorPW'));
    const there = answers(failed('idNotUnique')).server;
    const addressFor = await bigBlueButton.open(there, room());
    expect(addressFor({ name: 'Ada', moderates: false })).not.toContain('createTime');
  });

  it.each([
    ['Sales, part 2', 'Sales part 2'],
    ['A', 'Session'],
    [`${'x'.repeat(63)}\u{1F600}`, 'x'.repeat(63)],
  ])('gives the room a name the server takes: %s', async (name, taken) => {
    const { server, sent } = answers(MADE);
    await bigBlueButton.open(server, room({ name }));
    expect(sent().searchParams.get('name')).toBe(taken);
  });
});

describe('a server that does not help', () => {
  it.each([
    ['does not know the secret', () => new Response(failed('checksumError')), 'refused'],
    ['refuses the call', () => new Response(failed('somethingElse')), 'unreachable'],
    ['answers no XML', () => new Response('<html><br></html>'), 'unreachable'],
    ['answers something else', () => new Response('<a><b>SUCCESS</b></a>'), 'unreachable'],
    ['sends us on', () => Response.redirect('https://other.example.test/', 302), 'unreachable'],
    ['is broken', () => new Response('', { status: 500 }), 'unreachable'],
    ['answers too much', () => new Response('x'.repeat(70_000)), 'unreachable'],
  ])('%s', async (_what, answer, reason) => {
    const { server, send } = serverThat(answer);
    await expect(bigBlueButton.check(server)).rejects.toMatchObject({ reason });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('never puts the address into what is logged', async () => {
    const gone = () => Promise.reject(new TypeError(`failed: ${ADDRESS}/api?checksum=1`));
    const error = await bigBlueButton.check(serverThat(gone).server).catch((err: unknown) => err);
    expect(error).toMatchObject({ reason: 'unreachable', code: 'TypeError' });
    expect(String(error)).not.toContain('example.test');
  });
});
