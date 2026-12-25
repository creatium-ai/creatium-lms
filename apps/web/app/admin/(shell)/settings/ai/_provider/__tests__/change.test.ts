import type { AiCheckResult, AiProviderSettings, SavedAiKey } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../../../../_api/ai-provider';
import { runAiProvider } from '../change';
import { loadAiProviders } from '../load';

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../../../../../_api/ai-provider');

const settings: AiProviderSettings = { status: 'ready', inUse: null, providers: [] };
const ok = { ok: true, data: settings } as const;
const body = { model: 'm1', key: 'test-key-0001' };

const checkSays = (result: AiCheckResult['result']) =>
  vi.mocked(api.checkAiProvider).mockResolvedValue({ ok: true, data: { result } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.saveAiProvider).mockResolvedValue(ok);
  vi.mocked(api.chooseAiProvider).mockResolvedValue(ok);
  vi.mocked(api.removeAiProvider).mockResolvedValue(ok);
  vi.mocked(api.fetchAiProviders).mockResolvedValue(ok);
  checkSays('ok');
});

describe('an action of the section', () => {
  it('saves, chooses and removes, and draws the page again', async () => {
    const saved = { kind: 'saved', settings };
    expect(await runAiProvider({ do: 'save', provider: 'openai', body })).toEqual(saved);
    expect(await runAiProvider({ do: 'use', provider: 'google' })).toEqual(saved);
    expect(await runAiProvider({ do: 'remove', provider: 'anthropic' })).toEqual(saved);
    expect(api.saveAiProvider).toHaveBeenCalledWith('openai', body);
    expect(api.chooseAiProvider).toHaveBeenCalledWith('google');
    expect(api.removeAiProvider).toHaveBeenCalledWith('anthropic');
    expect(revalidatePath).toHaveBeenCalledTimes(3);
  });

  it('checks without drawing the page again', async () => {
    const data = { result: 'key_refused' } as const;
    vi.mocked(api.checkAiProvider).mockResolvedValue({ ok: true, data });
    const answer = await runAiProvider({ do: 'check', provider: 'openai', body });
    expect(answer).toEqual({ kind: 'checked', result: 'key_refused' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('does not save a new key that the provider refuses', async () => {
    checkSays('key_refused');
    const save = { do: 'save', provider: 'openai', body };
    expect(await runAiProvider(save)).toEqual({ kind: 'key_refused' });
    expect(api.checkAiProvider).toHaveBeenCalledWith('openai', body);
    expect(api.saveAiProvider).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
    // Another model for the key that is saved already asks nobody.
    const saved = await runAiProvider({ ...save, body: { model: 'm2' } });
    expect(saved).toEqual({ kind: 'saved', settings });
    expect(api.checkAiProvider).toHaveBeenCalledTimes(1);
  });

  it.each(['unreachable', 'limit_reached', 'no_model_access', 'not_accepted'] as const)(
    'saves a key when the check says %s, which may pass',
    async (result) => {
      checkSays(result);
      const saved = await runAiProvider({ do: 'save', provider: 'openai', body });
      expect(saved).toEqual({ kind: 'saved', settings });
    },
  );

  it('saves a key when it could not be checked', async () => {
    vi.mocked(api.checkAiProvider).mockResolvedValue({
      ok: false,
      kind: 'unavailable',
      reason: 'network',
    });
    const saved = await runAiProvider({ do: 'save', provider: 'openai', body });
    expect(saved).toEqual({ kind: 'saved', settings });
  });

  it('names the fields that are wrong, before and after asking the API', async () => {
    const short = { do: 'save', provider: 'openai', body: { model: 'a b', key: 'x' } };
    expect(await runAiProvider(short)).toEqual({ kind: 'invalid', fields: ['key', 'model'] });
    expect(api.saveAiProvider).not.toHaveBeenCalled();
    vi.mocked(api.saveAiProvider).mockResolvedValue({
      ok: false,
      kind: 'invalid',
      paths: ['body.key'],
    });
    expect(await runAiProvider({ do: 'save', provider: 'openai', body })).toEqual({
      kind: 'invalid',
      fields: ['key'],
    });
  });

  it.each([null, {}, { do: 'other', provider: 'openai' }, { do: 'use', provider: '../people' }])(
    'does nothing with %o',
    async (input) => {
      expect(await runAiProvider(input)).toEqual({ kind: 'invalid', fields: [] });
      expect(api.chooseAiProvider).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ kind: 'forbidden' }, 'refused'],
    [{ kind: 'signed_out' }, 'refused'],
    [{ kind: 'conflict' }, 'stale'],
    [{ kind: 'not_found' }, 'stale'],
    [{ kind: 'error', requestId: null }, 'failed'],
    [{ kind: 'unavailable', reason: 'auth' }, 'failed'],
    [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
    [{ kind: 'unreadable', requestId: null }, 'unreachable'],
  ] as const)('says %o as %s', async (failure, kind) => {
    vi.mocked(api.chooseAiProvider).mockResolvedValue({ ok: false, ...failure });
    expect(await runAiProvider({ do: 'use', provider: 'openai' })).toEqual({ kind });
  });

  it('never says of a check, which stores nothing, that it may be saved', async () => {
    const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;
    vi.mocked(api.checkAiProvider).mockResolvedValue(lost);
    const answer = await runAiProvider({ do: 'check', provider: 'openai', body });
    expect(answer).toEqual({ kind: 'failed' });
  });
});

describe('removing a key that is gone already, as after an answer that was lost', () => {
  const notFound = { ok: false, kind: 'not_found' } as const;
  const remove = { do: 'remove', provider: 'openai' };
  const stored = (key: SavedAiKey | null): AiProviderSettings => ({
    ...settings,
    providers: [{ provider: 'openai', model: 'm1', endpoint: null, key }],
  });
  const KEY: SavedAiKey = {
    lastFour: '0001',
    changedAt: '2026-12-19T20:00:00.000Z',
    changedBy: null,
    unreadable: false,
  };

  beforeEach(() => {
    vi.mocked(api.removeAiProvider).mockResolvedValue(notFound);
  });

  it('says that it is removed, with the settings as they are now', async () => {
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: true, data: stored(null) });
    expect(await runAiProvider(remove)).toEqual({ kind: 'saved', settings: stored(null) });
    expect(revalidatePath).toHaveBeenCalledTimes(1);
  });

  it('does not say so when a key is there again, or when nobody can tell', async () => {
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: true, data: stored(KEY) });
    expect(await runAiProvider(remove)).toEqual({ kind: 'stale' });
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await runAiProvider(remove)).toEqual({ kind: 'stale' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('looks only for a key that was to be removed', async () => {
    vi.mocked(api.chooseAiProvider).mockResolvedValue(notFound);
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: true, data: stored(null) });
    const use = { do: 'use', provider: 'openai' };
    expect(await runAiProvider(use)).toEqual({ kind: 'stale' });
    expect(api.fetchAiProviders).not.toHaveBeenCalled();
  });
});

describe('reading the settings', () => {
  it('tells a failure to read them apart from settings', async () => {
    expect(await loadAiProviders()).toEqual(settings);
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await loadAiProviders()).toBeNull();
  });
});
