// @vitest-environment node
import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { CHANGE_ID } from '../../../../../../test/waiting-changes';
import { decideOnChange } from '../../../../../_api/waiting-changes';
import { decideOnWaiting } from '../waiting';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/waiting-changes', () => ({ decideOnChange: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('deciding on a change that waits', () => {
  it.each([
    ['apply', 'applied'],
    ['discard', 'discarded'],
    // Somebody else was first.
    ['apply', 'discarded'],
  ] as const)('to %s says what became of it: %s', async (decision, state) => {
    vi.mocked(decideOnChange).mockResolvedValue({ ok: true, data: { state } });
    expect(await decideOnWaiting(COURSE_ID, CHANGE_ID, decision)).toEqual({ kind: state });
    expect(decideOnChange).toHaveBeenCalledWith(COURSE_ID, CHANGE_ID, decision);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${COURSE_ID}`);
  });

  it.each([
    ['conflict', { kind: 'conflict' }],
    ['not_found', { kind: 'gone' }],
    ['forbidden', { kind: 'forbidden' }],
  ] as const)('says why when the API answers %s', async (kind, expected) => {
    vi.mocked(decideOnChange).mockResolvedValue({ ok: false, kind });
    expect(await decideOnWaiting(COURSE_ID, CHANGE_ID, 'apply')).toEqual(expected);
  });

  it.each([
    ['../people', CHANGE_ID, 'apply'],
    [COURSE_ID, '../x', 'apply'],
    [COURSE_ID, CHANGE_ID, 'delete'],
  ])('asks nothing of the API for %s, %s, %s', async (...given) => {
    expect(await decideOnWaiting(...given)).toMatchObject({ kind: 'failed' });
    expect(decideOnChange).not.toHaveBeenCalled();
  });
});
