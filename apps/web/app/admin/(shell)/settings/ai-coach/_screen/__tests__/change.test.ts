// @vitest-environment node
import { revalidatePath } from 'next/cache';
import type { AiCoachBody, AiCoachChange } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readAiCoachToEdit,
  removeAiCoachPicture,
  saveAiCoach,
  saveAiCoachPicture,
} from '../../../../../../_api/ai-coach';
import { changeCoach, changeCoachPicture } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/ai-coach', async (load) => ({
  ...(await load<object>()),
  readAiCoachToEdit: vi.fn(),
  removeAiCoachPicture: vi.fn(),
  saveAiCoach: vi.fn(),
  saveAiCoachPicture: vi.fn(),
}));

const COACH = { isOn: true, name: 'Ada', url: 'https://coach.example.org/i/1' };
const PICTURE = { contentType: 'image/webp', data: 'UklGRg==' } as const;
const VERSION = '7d3f8f0e-5a55-4a1e-9f0c-1f1f8a4f0b11';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('LMS_WEB_URL', 'https://learn.example.org');
  vi.mocked(readAiCoachToEdit).mockResolvedValue({ ok: true, data: { ...COACH, picture: null } });
});
afterEach(() => vi.unstubAllEnvs());

describe('changing the coach', () => {
  it('saves it, and redraws every page', async () => {
    vi.mocked(saveAiCoach).mockResolvedValue({ ok: true, data: { ...COACH, picture: null } });
    expect(await changeCoach(COACH)).toEqual({ kind: 'done', coach: { ...COACH, picture: null } });
    expect(saveAiCoach).toHaveBeenCalledWith({ ...COACH, was: COACH });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('leaves a coach off that a colleague switched off, when only the name is changed', async () => {
    const off = { ...COACH, isOn: false, picture: null };
    vi.mocked(readAiCoachToEdit).mockResolvedValue({ ok: true, data: off });
    vi.mocked(saveAiCoach).mockResolvedValue({ ok: true, data: { ...off, name: 'Bea' } });
    expect(await changeCoach({ name: 'Bea' })).toMatchObject({ coach: { isOn: false } });
    const was = { ...COACH, isOn: false };
    expect(saveAiCoach).toHaveBeenCalledWith({ ...was, name: 'Bea', was });
  });

  it.each([
    [{ kind: 'unavailable', reason: 'network' }, 'failed'],
    [{ kind: 'signed_out' }, 'signed_out'],
  ])('sends nothing when the coach cannot be read now: %j', async (failure, kind) => {
    vi.mocked(readAiCoachToEdit).mockResolvedValue({ ok: false, ...failure } as never);
    expect(await changeCoach({ name: 'Bea' })).toEqual({ kind });
    expect(saveAiCoach).not.toHaveBeenCalled();
  });

  it.each([{}, { owner: 'x' }, null])('sends nothing for %j', async (input) => {
    expect(await changeCoach(input)).toEqual({ kind: 'invalid' });
    expect(saveAiCoach).not.toHaveBeenCalled();
  });

  it('saves a picture under its new address, and takes it away', async () => {
    const data = { ...COACH, picture: { version: VERSION } };
    vi.mocked(saveAiCoachPicture).mockResolvedValue({ ok: true, data });
    const picture = `/learner-api/me/coach-picture?v=${VERSION}`;
    expect(await changeCoachPicture(PICTURE)).toEqual({
      kind: 'done',
      coach: { ...COACH, picture },
    });
    vi.mocked(removeAiCoachPicture).mockResolvedValue({
      ok: true,
      data: { ...COACH, picture: null },
    });
    expect(await changeCoachPicture(null)).toMatchObject({
      kind: 'done',
      coach: { picture: null },
    });
  });

  it.each([
    'http://coach.example.org',
    'javascript:alert(1)',
    'https://me:secret@coach.example.org',
    'https://learn.example.org/courses',
    'https://learn.example.org:443/',
  ])('sends nothing for the link %s', async (url) => {
    expect(await changeCoach({ ...COACH, url })).toEqual({ kind: 'invalid' });
    expect(saveAiCoach).not.toHaveBeenCalled();
  });

  it('sends nothing that is not a picture', async () => {
    const svg = { ...PICTURE, contentType: 'image/svg+xml' };
    expect(await changeCoachPicture(svg)).toEqual({ kind: 'invalid' });
    expect(saveAiCoachPicture).not.toHaveBeenCalled();
  });

  it('tells a refusal, and redraws nothing', async () => {
    vi.mocked(saveAiCoach).mockResolvedValue({ ok: false, kind: 'forbidden' } as never);
    expect(await changeCoach(COACH)).toEqual({ kind: 'refused' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('two admins who change the coach', () => {
  /** An API that, as the real one, compares what was seen. The first two reads end together. */
  function anApi() {
    const stored = { coach: COACH as AiCoachBody };
    const waiting: (() => void)[] = [];
    let reads = 0;
    vi.mocked(readAiCoachToEdit).mockImplementation(async () => {
      const data = { ...stored.coach, picture: null };
      reads += 1;
      if (reads < 2) {
        await new Promise<void>((go) => waiting.push(go));
      }
      waiting.splice(0).forEach((go) => go());
      return { ok: true, data };
    });
    vi.mocked(saveAiCoach).mockImplementation(async ({ was, ...next }: AiCoachChange) => {
      const now = JSON.stringify(stored.coach);
      if (was && ![was, next].some((one) => JSON.stringify(one) === now)) {
        return { ok: false, kind: 'conflict', paths: ['isOn'] };
      }
      stored.coach = next;
      return { ok: true, data: { ...next, picture: null } };
    });
    return stored;
  }

  it.each([
    ['switches it off', [{ isOn: false }, { name: 'Bea' }]],
    ['renames it', [{ name: 'Bea' }, { isOn: false }]],
  ])('both keep their change when the one who %s is first', async (_, changes) => {
    const stored = anApi();
    const results = await Promise.all(changes.map((change) => changeCoach(change)));
    expect(results.map(({ kind }) => kind)).toEqual(['done', 'done']);
    expect(stored.coach).toEqual({ ...COACH, isOn: false, name: 'Bea' });
    expect(saveAiCoach).toHaveBeenCalledTimes(3);
  });

  it('give up after three tries, and are told no more than that it failed', async () => {
    vi.mocked(saveAiCoach).mockResolvedValue({ ok: false, kind: 'conflict', paths: ['name'] });
    expect(await changeCoach({ name: 'Bea' })).toEqual({ kind: 'failed' });
    expect(saveAiCoach).toHaveBeenCalledTimes(3);
  });

  it.each([
    [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
    [{ kind: 'conflict' }, 'failed'],
  ])('do not send again after %j', async (failure, kind) => {
    vi.mocked(saveAiCoach).mockResolvedValue({ ok: false, ...failure } as never);
    expect(await changeCoach({ name: 'Bea' })).toEqual({ kind });
    expect(saveAiCoach).toHaveBeenCalledTimes(1);
  });
});
