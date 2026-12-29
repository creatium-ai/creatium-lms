import type { CompletionMark } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { MarkResult } from '../../_actions/mark';
import { MarkComplete, type MarkCompleteProps } from '../MarkComplete';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const MINE = { day: '2026-12-01', reason: 'Attended the class on site' };
const THEIRS = { byName: 'Robin Vale', day: '2026-12-03', reason: 'Class on site' };
const LATER = { byName: null, day: '2026-12-04', reason: 'Signed the list' };
const seen = ({ day, reason }: CompletionMark) => ({ day, reason });

const send = vi.fn<MarkCompleteProps['send']>();
const onMarked = vi.fn();
let show: (now: CompletionMark | null) => void;

function Page({ first }: { first: CompletionMark | null }): JSX.Element {
  const [now, setNow] = useState(first);
  show = setNow;
  return <MarkComplete name="Grace" now={now} send={send} onMarked={onMarked} onClose={vi.fn()} />;
}

/** The answers in turn, and what the page shows once each refusal had it read again. */
function answers(...all: [MarkResult['kind'], (CompletionMark | null)?][]): void {
  for (const [kind, now] of all) {
    send.mockResolvedValueOnce({ kind } as MarkResult);
    if (now !== undefined) {
      router.refresh.mockImplementationOnce(() => show(now));
    }
  }
}
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const save = () => userEvent.click(screen.getByRole('button', { name: 'Mark as complete' }));
const alert = () => screen.getByRole('alert').textContent;

function open(first: CompletionMark | null = null): void {
  renderInTheme(<Page first={first} />);
  fireEvent.change(field('Completed on'), { target: { value: MINE.day } });
  fireEvent.change(field('Reason'), { target: { value: MINE.reason } });
}

beforeEach(() => {
  send.mockReset();
  router.refresh.mockReset();
  onMarked.mockReset();
});
afterEach(cleanup);

describe('a course that somebody else marked while this was open', () => {
  it('is still sent as not marked when the page behind was read again', async () => {
    answers(['done']);
    open();
    act(() => show(THEIRS));
    await save();
    expect(send).toHaveBeenCalledExactlyOnceWith(MINE, null);
  });

  it('keeps what was typed, says what it is now, and goes over it only when asked again', async () => {
    answers(['moved', THEIRS], ['done']);
    open();
    await save();
    await waitFor(() =>
      expect(alert()).toContain(
        'Robin Vale marked Grace as complete after you opened this, for 3 Dec 2026: “Class on site”.',
      ),
    );
    expect(alert()).toContain('Your change is not saved.');
    expect([field('Completed on').value, field('Reason').value]).toEqual([MINE.day, MINE.reason]);
    expect(onMarked).not.toHaveBeenCalled();
    await save();
    expect(send).toHaveBeenLastCalledWith(MINE, seen(THEIRS));
    expect(onMarked).toHaveBeenCalledOnce();
  });

  it('is asked about again when it changes once more', async () => {
    answers(['moved', THEIRS], ['moved', LATER], ['done']);
    open();
    await save();
    await waitFor(() => expect(alert()).toContain('3 Dec 2026'));
    await save();
    await waitFor(() => expect(alert()).toContain('Somebody marked Grace as complete'));
    await save();
    expect(send).toHaveBeenLastCalledWith(MINE, seen(LATER));
  });

  it('says when a mark that was shown is undone', async () => {
    answers(['moved', THEIRS], ['moved', null], ['done']);
    open();
    await save();
    await waitFor(() => expect(alert()).toContain('3 Dec 2026'));
    await save();
    await waitFor(() => expect(alert()).toContain('was undone after you opened this'));
    await save();
    expect(send).toHaveBeenLastCalledWith(MINE, null);
  });

  it('asks for a reload when the new mark is not known, and does not go over it', async () => {
    answers(['moved'], ['moved']);
    open();
    await save();
    await waitFor(() => expect(alert()).toContain('Reload the page to see what it is now.'));
    expect(alert()).not.toContain('Press');
    await save();
    expect(send).toHaveBeenLastCalledWith(MINE, null);
  });
});
