import type { DueDate } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { DueResult } from '../../_actions/due';
import { ChangeDue, type ChangeDueProps } from '../ChangeDue';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const on = (day: string): DueDate => ({ kind: 'fixed', at: `${day}T23:59:59.000Z` });
const [SEEN, THEIRS, LATER, MINE] = ['2990-03-01', '2990-05-12', '2990-06-20', '2990-08-02'];
const NONE: DueDate = { kind: 'none' };

const send = vi.fn<ChangeDueProps['send']>();
const onSaved = vi.fn();
let show: (due: DueDate) => void;

function Page({ first }: { first: DueDate }): JSX.Element {
  const [due, setDue] = useState(first);
  show = setDue;
  return <ChangeDue name="Grace" due={due} send={send} onSaved={onSaved} onClose={vi.fn()} />;
}

/** The answers in turn, and what the page shows once each refusal had it read again. */
function answers(...all: [DueResult['kind'], DueDate?][]): void {
  for (const [kind, now] of all) {
    send.mockResolvedValueOnce({ kind } as DueResult);
    if (now) {
      router.refresh.mockImplementationOnce(() => show(now));
    }
  }
}
const field = () => screen.getByLabelText<HTMLInputElement>('Due date');
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
async function change(first: DueDate = on(SEEN)): Promise<void> {
  renderInTheme(<Page first={first} />);
  await userEvent.clear(field());
  await userEvent.type(field(), MINE);
  await save();
}
const alert = () => screen.getByRole('alert').textContent;

beforeEach(() => {
  send.mockReset();
  router.refresh.mockReset();
  onSaved.mockReset();
});
afterEach(cleanup);

describe('a due date that somebody else changed while this one was open', () => {
  it('is sent with the one that was on screen when it opened', async () => {
    answers(['done']);
    await change();
    expect(send).toHaveBeenCalledExactlyOnceWith(on(MINE), on(SEEN));
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('is still sent with that one when the page behind was read again', async () => {
    answers(['done']);
    renderInTheme(<Page first={on(SEEN)} />);
    act(() => show(on(THEIRS)));
    await save();
    expect(send).toHaveBeenCalledExactlyOnceWith(on(SEEN), on(SEEN));
  });

  it('keeps what was typed, says what it is now, and saves over it only when asked again', async () => {
    answers(['moved', on(THEIRS)], ['done']);
    await change();
    await waitFor(() => expect(alert()).toContain('it is 12 May 2990 now'));
    expect(alert()).toContain('Your change is not saved.');
    expect(field().value).toBe(MINE);
    expect(onSaved).not.toHaveBeenCalled();
    await save();
    expect(send).toHaveBeenLastCalledWith(on(MINE), on(THEIRS));
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it('is asked about again when it changes once more', async () => {
    answers(['moved', on(THEIRS)], ['moved', on(LATER)], ['done']);
    await change();
    await waitFor(() => expect(alert()).toContain('12 May 2990'));
    await save();
    await waitFor(() => expect(alert()).toContain('it is 20 Jun 2990 now'));
    await save();
    expect(send).toHaveBeenLastCalledWith(on(MINE), on(LATER));
  });

  it('says when there is none any more', async () => {
    answers(['moved', NONE]);
    await change();
    await waitFor(() => expect(alert()).toContain('there is none now'));
  });

  it('asks for a reload when the new one is not known, and does not save over it', async () => {
    answers(['moved'], ['moved']);
    await change();
    await waitFor(() => expect(alert()).toContain('Reload the page to see what it is now.'));
    expect(alert()).not.toContain('Press Save');
    await save();
    expect(send).toHaveBeenLastCalledWith(on(MINE), on(SEEN));
  });
});
