// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { callApi, type FailureCode } from '../../../../_api/call';
import { deleteEventAction, saveEventAction } from '../_actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../_api/call', () => ({ callApi: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const GIVEN = {
  ...{ title: 'Town hall', allDay: false, timeZone: 'UTC', audience: { kind: 'everyone' } },
  ...{ startsAt: '2027-05-04T08:00:00.000Z', endsAt: '2027-05-04T09:00:00.000Z' },
  ...{ place: null, link: null, note: null },
};
const fails = (code: FailureCode, status: number, ...paths: string[]) =>
  vi
    .mocked(callApi)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null, paths } });
const sent = () => vi.mocked(callApi).mock.calls.map(([{ method, path }]) => [method, path]);

beforeEach(() => vi.resetAllMocks());

it('sends a new event, a change and a deletion to their own places', async () => {
  vi.mocked(callApi).mockResolvedValue({ ok: true, data: null });
  expect(await saveEventAction(null, { ...GIVEN, id: ID })).toEqual({ kind: 'saved' });
  await saveEventAction(ID, { ...GIVEN, revision: 1 });
  await deleteEventAction(ID, 1);
  expect(sent()).toEqual([
    ['POST', '/calendar-events'],
    ['PUT', `/calendar-events/${ID}`],
    ['DELETE', `/calendar-events/${ID}`],
  ]);
  expect(vi.mocked(callApi).mock.calls[2]?.[0].query).toEqual({ revision: '1' });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/calendar');
});

it('sends nothing the API would refuse', async () => {
  const refused = { kind: 'refused', reason: 'failed', requestId: null };
  expect(await saveEventAction('../x', { ...GIVEN, revision: 1 })).toEqual(refused);
  expect(await saveEventAction(null, { ...GIVEN, id: ID, title: ' ' })).toEqual(refused);
  expect(await deleteEventAction(ID, 'x')).toEqual(refused);
  expect(callApi).not.toHaveBeenCalled();
});

it.each([
  ['moved', ['conflict', 409, 'body.revision']],
  ['full', ['conflict', 409, 'limit']],
  ['made_otherwise', ['conflict', 409, 'body.id']],
  ['no_audience', ['conflict', 409, 'body.audience']],
  ['busy', ['conflict', 409]],
  ['gone', ['not_found', 404]],
  ['not_allowed', ['forbidden', 403]],
  ['unreachable', ['unreachable', 0]],
] as const)('says %s', async (reason, [code, status, ...paths]) => {
  fails(code, status, ...paths);
  const answer = await saveEventAction(ID, { ...GIVEN, revision: 1 });
  expect(answer).toMatchObject({ kind: 'refused', reason });
});
