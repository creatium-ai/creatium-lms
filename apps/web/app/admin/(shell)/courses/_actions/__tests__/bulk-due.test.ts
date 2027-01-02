// @vitest-environment node
import { BULK_DUE_CHANGED, BULK_DUE_TOO_MANY } from '@open-lms/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, LEARNER_ID } from '../../../../../../test/courses';
import { changeDueDates, checkDueDates } from '../../../../../_api/bulk-due';
import { applyBulkDue, checkBulkDue } from '../bulk-due';

vi.mock('../../../../../_api/bulk-due', () => ({
  changeDueDates: vi.fn(),
  checkDueDates: vi.fn(),
}));

const change = { due: { kind: 'none' }, who: { people: [LEARNER_ID] } } as const;
const left = {
  ...{ notEnrolled: 0, finished: 1, accessEnded: 0 },
  ...{ dueElsewhere: 0, alreadySo: 0, accessEndsBefore: 0 },
};

beforeEach(() => vi.resetAllMocks());

describe('one due date for many people', () => {
  it('gives the counts of a check', async () => {
    const check = { changes: 1, keepEarlier: 1, left, seen: 'key' };
    vi.mocked(checkDueDates).mockResolvedValue({ ok: true, data: check });
    expect(await checkBulkDue(COURSE_ID, change)).toEqual({ kind: 'checked', check });
    expect(checkDueDates).toHaveBeenCalledWith(COURSE_ID, change);
  });

  it('sends nothing without the key of a check, or for nobody', async () => {
    expect(await applyBulkDue(COURSE_ID, change)).toMatchObject({ kind: 'failed' });
    expect(await checkBulkDue(COURSE_ID, { ...change, who: { people: [] } })).toMatchObject({
      kind: 'failed',
    });
    expect(changeDueDates).not.toHaveBeenCalled();
    expect(checkDueDates).not.toHaveBeenCalled();
  });

  it('gives what was saved, with who keeps an earlier date', async () => {
    const data = { changed: 2, keepEarlier: 1, left };
    vi.mocked(changeDueDates).mockResolvedValue({ ok: true, data });
    const result = await applyBulkDue(COURSE_ID, { ...change, seen: 'key' });
    expect(result).toEqual({ kind: 'done', ...data });
  });

  it('tells people who changed meanwhile from another change that is being made', async () => {
    const save = () => applyBulkDue(COURSE_ID, { ...change, seen: 'key' });
    const conflict = { ok: false, kind: 'conflict' } as const;
    vi.mocked(changeDueDates).mockResolvedValueOnce({ ...conflict, paths: [BULK_DUE_CHANGED] });
    expect(await save()).toEqual({ kind: 'moved' });
    vi.mocked(changeDueDates).mockResolvedValueOnce(conflict);
    expect(await save()).toEqual({ kind: 'conflict' });
  });

  it.each([
    ['body.due.at', 'past'],
    [BULK_DUE_TOO_MANY, 'too_many'],
  ])('reads a refusal at %s as %s', async (path, kind) => {
    vi.mocked(checkDueDates).mockResolvedValue({ ok: false, kind: 'invalid', paths: [path] });
    expect(await checkBulkDue(COURSE_ID, change)).toEqual({ kind });
  });
});
