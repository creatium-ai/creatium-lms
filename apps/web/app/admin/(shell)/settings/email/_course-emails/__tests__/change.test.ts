// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, expect, it, vi } from 'vitest';
import { changeCourseEmails, fetchCourseEmails } from '../../../../../../_api/course-emails';
import { changeEmails, readEmails } from '../change';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../../_api/course-emails', () => ({
  changeCourseEmails: vi.fn(),
  fetchCourseEmails: vi.fn(),
}));

const EMAILS = { enabled: true, problem: null, notSent: 0, unsure: 0 };

beforeEach(() => vi.resetAllMocks());

it('saves it, and reads the page again', async () => {
  vi.mocked(changeCourseEmails).mockResolvedValue({ ok: true, data: EMAILS });
  expect(await changeEmails({ enabled: true })).toEqual({ kind: 'done', emails: EMAILS });
  expect(changeCourseEmails).toHaveBeenCalledWith({ enabled: true });
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/email');
});

it('sends nothing that is no such change', async () => {
  for (const input of [null, {}, { enabled: 'yes' }, { enabled: true, more: 1 }]) {
    expect(await changeEmails(input)).toEqual({ kind: 'invalid' });
  }
  expect(changeCourseEmails).not.toHaveBeenCalled();
});

it.each([
  [{ kind: 'conflict', paths: ['problem'] }, 'cannot_send'],
  [{ kind: 'conflict' }, 'failed'],
  [{ kind: 'forbidden' }, 'refused'],
  [{ kind: 'unavailable', reason: 'network' }, 'unreachable'],
] as const)('says why it is not saved: %j', async (failure, kind) => {
  vi.mocked(changeCourseEmails).mockResolvedValue({ ok: false, ...failure } as never);
  expect(await changeEmails({ enabled: true })).toEqual({ kind });
});

it('reads what is saved now, or nothing where that cannot be read', async () => {
  vi.mocked(fetchCourseEmails).mockResolvedValueOnce({ ok: true, data: EMAILS });
  expect(await readEmails()).toEqual(EMAILS);
  // Back and Forward must not bring the page back as it was before the change.
  expect(revalidatePath).toHaveBeenCalledWith('/admin/settings/email');
  vi.mocked(revalidatePath).mockClear();
  vi.mocked(fetchCourseEmails).mockResolvedValueOnce({ ok: false, kind: 'not_found' });
  expect(await readEmails()).toBeNull();
  expect(revalidatePath).not.toHaveBeenCalled();
});
