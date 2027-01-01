// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { changeReminders, fetchReminders } from '../../../../../../_api/reminders';
import { readReminders, saveReminders } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/reminders', () => ({
  changeReminders: vi.fn(),
  fetchReminders: vi.fn(),
}));

const BODY = {
  enabled: true,
  managers: true,
  completions: true,
  daysBefore: [7, 1],
  daysAfter: [1, 7],
};
const REMINDERS = { ...BODY, problem: null, notSent: 0, unsure: 0 };

beforeEach(() => vi.resetAllMocks());

it('saves them, and reads the page again', async () => {
  vi.mocked(changeReminders).mockResolvedValue({ ok: true, data: REMINDERS });
  expect(await saveReminders(BODY)).toEqual({ kind: 'done', emails: REMINDERS });
  expect(changeReminders).toHaveBeenCalledWith(BODY);
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/email');
});

it('sends nothing that is no such change', async () => {
  const none = { ...BODY, daysBefore: [], daysAfter: [] };
  const { completions: _leftOut, ...missing } = BODY;
  for (const input of [null, missing, { ...BODY, daysBefore: [61] }, none]) {
    expect(await saveReminders(input)).toEqual({ kind: 'invalid' });
  }
  expect(changeReminders).not.toHaveBeenCalled();
});

it('says when this LMS cannot send email any more', async () => {
  const failure = { ok: false, kind: 'conflict', paths: ['problem'] };
  vi.mocked(changeReminders).mockResolvedValue(failure as never);
  expect(await saveReminders(BODY)).toEqual({ kind: 'cannot_send' });
});

it('says how they are now when someone else changed them', async () => {
  const failure = { ok: false, kind: 'conflict', paths: ['was'] };
  vi.mocked(changeReminders).mockResolvedValue(failure as never);
  const now = { ...REMINDERS, enabled: false };
  vi.mocked(fetchReminders).mockResolvedValueOnce({ ok: true, data: now });
  expect(await saveReminders({ ...BODY, was: BODY })).toEqual({ kind: 'changed', emails: now });
  vi.mocked(fetchReminders).mockResolvedValueOnce({ ok: false, kind: 'unavailable' } as never);
  expect(await saveReminders({ ...BODY, was: BODY })).toEqual({ kind: 'failed' });
});

it('reads how they are saved, and the page again, after a lost answer', async () => {
  vi.mocked(fetchReminders).mockResolvedValueOnce({ ok: true, data: REMINDERS });
  expect(await readReminders()).toEqual(REMINDERS);
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/email');
  vi.mocked(fetchReminders).mockResolvedValueOnce({ ok: false, kind: 'unavailable' } as never);
  expect(await readReminders()).toBeNull();
});
