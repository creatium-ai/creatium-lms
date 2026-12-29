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
const SEEN = '2026-12-19T20:00:00.123Z';
const body = { model: 'm1', key: 'test-key-0001', seenChangedAt: SEEN };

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
    expect(
      await runAiProvider({ do: 'remove', provider: 'anthropic', seenChangedAt: SEEN }),
    ).toEqual(saved);
    expect(api.saveAiProvider).toHaveBeenCalledWith('openai', body);
    expect(api.chooseAiProvider).toHaveBeenCalledWith('google');
    expect(api.removeAiProvider).toHaveBeenCalledWith('anthropic', SEEN);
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

  it.each([
    ['no answer came', { kind: 'unavailable', reason: 'network' }],
    ['there were too many checks', { kind: 'too_many' }],
  ] as const)('saves a key that could not be checked, as %s', async (_why, failure) => {
    vi.mocked(api.checkAiProvider).mockResolvedValue({ ok: false, ...failure });
    const saved = await runAiProvider({ do: 'save', provider: 'openai', body });
    expect(saved).toEqual({ kind: 'saved', settings });
  });

  it('names the fields that are wrong, before and after asking the API', async () => {
    const short = { do: 'save', provider: 'openai', body: { model: 'a b', key: 'x' } };
    expect(await runAiProvider(short)).toEqual({
      kind: 'invalid',
      fields: ['key', 'model'],
      feedback: { key: 'too_short' },
    });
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

  it.each(['save', 'check'] as const)(
    'reports safe field feedback when asked to %s',
    async (what) => {
      expect(
        await runAiProvider({
          do: what,
          provider: 'openai',
          body: { model: ' ', key: 'x'.repeat(11) },
        }),
      ).toEqual({
        kind: 'invalid',
        fields: ['key', 'model'],
        feedback: { key: 'too_short', model: 'required' },
      });
      expect(
        await runAiProvider({
          do: what,
          provider: 'openai',
          body: { model: 'x'.repeat(129), key: 'y'.repeat(1001) },
        }),
      ).toEqual({
        kind: 'invalid',
        fields: ['key', 'model'],
        feedback: { key: 'too_long', model: 'too_long' },
      });
      expect(api.checkAiProvider).not.toHaveBeenCalled();
      expect(api.saveAiProvider).not.toHaveBeenCalled();
    },
  );

  it.each([null, {}, { do: 'other', provider: 'openai' }, { do: 'use', provider: '../people' }])(
    'does nothing with %o',
    async (input) => {
      expect(await runAiProvider(input)).toEqual({ kind: 'invalid', fields: [] });
      expect(api.chooseAiProvider).not.toHaveBeenCalled();
    },
  );

  it.each([12, 1000])(
    'checks a trimmed key of length %s and a model at the limit',
    async (length) => {
      const key = 'x'.repeat(length);
      const model = 'm'.repeat(128);
      const answer = await runAiProvider({
        do: 'check',
        provider: 'openai',
        body: { key: ` ${key} `, model: ` ${model} ` },
      });
      expect(answer).toEqual({ kind: 'checked', result: 'ok' });
      expect(api.checkAiProvider).toHaveBeenCalledWith('openai', { key, model });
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

  it('says so when there were too many checks', async () => {
    vi.mocked(api.checkAiProvider).mockResolvedValue({ ok: false, kind: 'too_many' });
    const answer = await runAiProvider({ do: 'check', provider: 'openai', body });
    expect(answer).toEqual({ kind: 'too_many' });
    expect(api.fetchAiProviders).not.toHaveBeenCalled();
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
  const remove = { do: 'remove', provider: 'openai', seenChangedAt: SEEN };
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

describe('a key that was changed since the page was opened', () => {
  const moved = { ok: false as const, kind: 'conflict' as const, paths: ['seenChangedAt'] };
  const now: AiProviderSettings = { ...settings, inUse: 'openai' };
  const sent = {
    save: { do: 'save', provider: 'openai', body },
    check: { do: 'check', provider: 'openai', body },
    remove: { do: 'remove', provider: 'openai', seenChangedAt: SEEN },
  } as const;

  beforeEach(() => {
    vi.mocked(api.checkAiProvider).mockResolvedValue(moved);
    vi.mocked(api.saveAiProvider).mockResolvedValue(moved);
    vi.mocked(api.removeAiProvider).mockResolvedValue(moved);
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: true, data: now });
  });

  it.each(['save', 'check', 'remove'] as const)(
    'is said of a %s, with what is there now and never what was typed',
    async (what) => {
      const answer = await runAiProvider(sent[what]);
      expect(answer).toEqual({ kind: 'moved', what, settings: now });
      expect(JSON.stringify(answer)).not.toContain(body.key);
    },
  );

  it('is said without what is there now when that could not be read', async () => {
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await runAiProvider(sent.save)).toEqual({ kind: 'stale' });
  });

  it('is not removed without saying which one was seen', async () => {
    const answer = await runAiProvider({ do: 'remove', provider: 'openai' });
    expect(answer).toEqual({ kind: 'invalid', fields: [] });
    expect(api.removeAiProvider).not.toHaveBeenCalled();
  });
});

describe('reading the settings', () => {
  it('tells a failure to read them apart from settings', async () => {
    expect(await loadAiProviders()).toEqual(settings);
    vi.mocked(api.fetchAiProviders).mockResolvedValue({ ok: false, kind: 'forbidden' });
    expect(await loadAiProviders()).toBeNull();
  });
});
