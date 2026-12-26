// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { changeReminders } from '../../../../../../_api/reminders';
import { saveReminders } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/reminders', () => ({ changeReminders: vi.fn() }));

const BODY = { enabled: true, managers: true, daysBefore: [7, 1], daysAfter: [1, 7] };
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
  const missing = { enabled: true, daysBefore: [7, 1], daysAfter: [1, 7] };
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
