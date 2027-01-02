import type { MeetingServerSettings } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../../../../../_api/meeting-server';
import { runMeetings } from '../change';

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../../../../_api/meeting-server');

const settings: MeetingServerSettings = { status: 'ready', server: null };
const ok = { ok: true, data: settings } as const;
const seenChangedAt = '2026-12-19T20:00:00.000Z';
const body = { address: 'https://meet.example.test', secret: 'made-up-secret', seenChangedAt };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.saveMeetingServer).mockResolvedValue(ok);
  vi.mocked(api.removeMeetingServer).mockResolvedValue(ok);
});

it('saves and removes, and draws the page again', async () => {
  expect(await runMeetings({ do: 'save', body })).toEqual({ kind: 'saved', settings });
  expect(await runMeetings({ do: 'remove', seenChangedAt })).toEqual({ kind: 'saved', settings });
  expect(api.saveMeetingServer).toHaveBeenCalledWith({ ...body, provider: 'bigbluebutton' });
  expect(api.removeMeetingServer).toHaveBeenCalledWith(seenChangedAt);
  expect(revalidatePath).toHaveBeenCalledTimes(2);
});

it('checks without drawing the page again', async () => {
  const data = { result: 'unreachable' } as const;
  vi.mocked(api.checkMeetingServer).mockResolvedValue({ ok: true, data });
  expect(await runMeetings({ do: 'check', body })).toEqual({ kind: 'checked', ...data });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it.each([
  [null, []],
  [{ do: 'save', body: { ...body, address: 'http://meet.example.test' } }, ['address']],
  [{ do: 'save', body: { ...body, secret: 'two words' } }, ['secret']],
])('asks the API nothing with %o, and names the field', async (input, fields) => {
  expect(await runMeetings(input)).toEqual({ kind: 'invalid', fields });
  expect(api.saveMeetingServer).not.toHaveBeenCalled();
});

it.each([
  [
    { kind: 'invalid', paths: ['body.secret'] },
    { kind: 'invalid', fields: ['secret'] },
  ],
  [{ kind: 'forbidden' }, { kind: 'refused' }],
  [{ kind: 'conflict' }, { kind: 'stale' }],
  [{ kind: 'unavailable', reason: 'network' }, { kind: 'failed' }],
] as const)('says how a refusal went: %o', async (failure, answer) => {
  vi.mocked(api.saveMeetingServer).mockResolvedValue({ ok: false, ...failure } as never);
  expect(await runMeetings({ do: 'save', body })).toEqual(answer);
});
