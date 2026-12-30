import type { CreatiumSettings } from '@open-lms/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import * as api from '../../../../../_api/creatium';
import { runCreatium } from '../change';

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../../../../_api/creatium');

const settings: CreatiumSettings = { status: 'ready', key: null };
const ok = { ok: true, data: settings } as const;
const seenChangedAt = '2026-12-19T20:00:00.000Z';
const body = { key: 'sk_live_made-up-0001', seenChangedAt };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.saveCreatiumKey).mockResolvedValue(ok);
  vi.mocked(api.removeCreatiumKey).mockResolvedValue(ok);
});

it('saves and removes, and draws the page again', async () => {
  expect(await runCreatium({ do: 'save', body })).toEqual({ kind: 'saved', settings });
  expect(await runCreatium({ do: 'remove', seenChangedAt })).toEqual({ kind: 'saved', settings });
  expect(api.saveCreatiumKey).toHaveBeenCalledWith(body);
  expect(api.removeCreatiumKey).toHaveBeenCalledWith(seenChangedAt);
  expect(revalidatePath).toHaveBeenCalledTimes(2);
});

it('checks without drawing the page again', async () => {
  const data = { result: 'key_refused' } as const;
  vi.mocked(api.checkCreatiumKey).mockResolvedValue({ ok: true, data });
  expect(await runCreatium({ do: 'check', body: {} })).toEqual({ kind: 'checked', ...data });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it.each([null, {}, { do: 'other' }, { do: 'save', body: { key: 'sk-of-another-service' } }])(
  'asks the API nothing with %o',
  async (input) => {
    expect(await runCreatium(input)).toEqual({ kind: 'invalid' });
    expect(api.saveCreatiumKey).not.toHaveBeenCalled();
  },
);

it.each([
  [{ kind: 'invalid', paths: ['body.key'] }, 'invalid'],
  [{ kind: 'signed_out' }, 'refused'],
  [{ kind: 'conflict' }, 'stale'],
  [{ kind: 'unavailable', reason: 'network' }, 'failed'],
] as const)('says how a refusal went: %o', async (failure, kind) => {
  vi.mocked(api.saveCreatiumKey).mockResolvedValue({ ok: false, ...failure } as never);
  expect(await runCreatium({ do: 'save', body })).toEqual({ kind });
});
