// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callApi, type FailureCode } from '../../../../../_api/call';
import {
  deleteBadgeAction,
  giveBadgeAction,
  saveBadgeAction,
  takeBadgeBackAction,
} from '../_actions';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/call', () => ({ callApi: vi.fn() }));

const ID = '11111111-1111-4111-8111-111111111111';
const PERSON = '22222222-2222-4222-8222-222222222222';
const GIVEN = { name: 'Aid', about: 'Did it.', shape: 'star', goal: { kind: 'hand' } };
const CHANGE = { ...GIVEN, active: true, revision: 1 };
const fails = (code: FailureCode, status: number, ...paths: string[]) =>
  vi
    .mocked(callApi)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null, paths } });

beforeEach(() => vi.resetAllMocks());

describe('changing badges', () => {
  it('sends each change to its own place', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { id: ID } });
    await saveBadgeAction(null, { ...GIVEN, key: ID });
    await saveBadgeAction(ID, CHANGE);
    await giveBadgeAction(ID, PERSON);
    await takeBadgeBackAction(ID, PERSON);
    await deleteBadgeAction(ID, 1);
    expect(vi.mocked(callApi).mock.calls.map(([{ method, path }]) => [method, path])).toEqual([
      ['POST', '/badges'],
      ['PUT', `/badges/${ID}`],
      ['PUT', `/badges/${ID}/people/${PERSON}`],
      ['DELETE', `/badges/${ID}/people/${PERSON}`],
      ['DELETE', `/badges/${ID}`],
    ]);
    expect(revalidatePath).toHaveBeenCalledTimes(5);
  });

  it('sends nothing the API would refuse', async () => {
    const refused = { kind: 'refused', reason: 'failed', requestId: null };
    expect(await saveBadgeAction('../x', CHANGE)).toEqual(refused);
    expect(await saveBadgeAction(null, { ...GIVEN, key: ID, name: ' ' })).toEqual(refused);
    expect(await giveBadgeAction(ID, '../x')).toEqual(refused);
    expect(await takeBadgeBackAction(ID, null)).toEqual(refused);
    expect(await deleteBadgeAction(ID, 'x')).toEqual(refused);
    expect(callApi).not.toHaveBeenCalled();
  });

  it('says in the words of the API that there is no room for the picture', async () => {
    vi.mocked(callApi).mockResolvedValue({
      ok: false,
      failure: { code: 'company_storage_limit', status: 409, requestId: null, limit: 1_000_000 },
    });
    const answer = await saveBadgeAction(ID, CHANGE);
    expect(answer).toMatchObject({
      kind: 'refused',
      message: expect.stringContaining('This LMS has a limit of'),
    });
  });

  it.each([
    ['moved', ['conflict', 409, 'body.revision']],
    ['full', ['conflict', 409, 'limit']],
    ['made_otherwise', ['conflict', 409, 'body.key']],
    ['no_goal', ['conflict', 409, 'body.goal']],
    ['given', ['conflict', 409, 'people']],
    ['inactive', ['conflict', 409, 'active']],
    ['busy', ['conflict', 409]],
    ['gone', ['not_found', 404]],
    ['not_allowed', ['forbidden', 403]],
    ['unreachable', ['unreachable', 0]],
  ] as const)('says %s', async (reason, [code, status, ...paths]) => {
    fails(code, status, ...paths);
    expect(await saveBadgeAction(ID, CHANGE)).toMatchObject({ kind: 'refused', reason });
  });
});
