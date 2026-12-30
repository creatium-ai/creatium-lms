import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID } from '../../../../../../test/courses';
import { enrolRoundAction } from '../../_actions/actions';
import { toRow } from '../model';
import { useLearnerActions } from '../useLearnerActions';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../../_actions/actions', () => ({ enrolRoundAction: vi.fn() }));

it('reports a lost reenrollment reply as unconfirmed and sends the request once', async () => {
  const row = { ...toRow(aLearner()), removed: true };
  vi.mocked(enrolRoundAction).mockResolvedValue([
    { userId: row.userId, outcome: 'enrolment_unconfirmed' },
  ]);
  const { result } = renderHook(() =>
    useLearnerActions(COURSE_ID, { view: null, list: { current: null } }),
  );
  act(() => result.current.start(row));
  await waitFor(() =>
    expect(result.current.message).toEqual({
      ok: false,
      text: expect.stringMatching(
        /^Enrollment not confirmed for Grace Mbeki: the enrollment may have been saved/,
      ),
    }),
  );
  expect(enrolRoundAction).toHaveBeenCalledExactlyOnceWith(COURSE_ID, [row.userId]);
});
