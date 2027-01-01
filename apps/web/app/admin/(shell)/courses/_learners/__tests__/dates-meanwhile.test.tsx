import type { ChangeEnrolmentBody, DueDate } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ChangeDates, type ChangeDatesProps } from '../ChangeDates';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const fixed = (at: string): DueDate => ({ kind: 'fixed', at });
// Noon, as the API may hold it: the dialog only shows the day.
const SEEN_DUE = fixed('2999-01-14T12:00:00.000Z');
const THEIR_DUE = fixed('2999-05-12T23:59:59.000Z');
const TYPED_DUE = fixed('2999-02-14T23:59:59.000Z');
const SEEN_END = '2999-06-01T23:59:59.000Z';
const THEIR_END = '2999-07-01T23:59:59.000Z';
const TYPED_END = '2999-08-01T23:59:59.000Z';

interface Stored {
  due: DueDate;
  endsAt: string | null;
}

const send = vi.fn<ChangeDatesProps['send']>();
const onSaved = vi.fn();
let show: (stored: Stored) => void;

function Page(): JSX.Element {
  const [stored, setStored] = useState<Stored>({ due: SEEN_DUE, endsAt: SEEN_END });
  show = setStored;
  return (
    <ChangeDates name="Grace Mbeki" {...stored} send={send} onSaved={onSaved} onClose={vi.fn()} />
  );
}

const dueField = () => screen.getByLabelText<HTMLInputElement>('Due date');
const endField = () => screen.getByLabelText<HTMLInputElement>('Last day of access');
const fill = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const sent = (call: number): ChangeEnrolmentBody | undefined => send.mock.calls[call]?.[0];
const says = (text: string) =>
  waitFor(() => expect(screen.getByRole('alert').textContent).toContain(text));

/** Saves both days typed in the dialog, while somebody else has stored `now`. */
async function saveBothWhile(now: Stored, words: string): Promise<void> {
  send.mockResolvedValueOnce({ kind: 'moved' });
  router.refresh.mockImplementationOnce(() => show(now));
  renderInTheme(<Page />);
  fill(dueField(), '2999-02-14');
  fill(endField(), '2999-08-01');
  save();
  await says(words);
}

beforeEach(() => {
  vi.resetAllMocks();
  send.mockResolvedValue({ kind: 'done' });
});
afterEach(cleanup);

describe('days that somebody else changed while the dialog was open', () => {
  it.each([
    [
      'only the due date',
      { due: THEIR_DUE, endsAt: SEEN_END },
      'This due date was changed after you opened it: it is 12 May 2999 now.',
    ],
    [
      'only the end',
      { due: SEEN_DUE, endsAt: THEIR_END },
      'The day access ends was changed after you opened this: access ends 1 Jul 2999 now.',
    ],
    [
      'both',
      { due: THEIR_DUE, endsAt: THEIR_END },
      'the due date is 12 May 2999 now and access ends 1 Jul 2999 now.',
    ],
  ])('says so of %s, keeps what was typed and saves over it next', async (_case, now, words) => {
    await saveBothWhile(now, words);
    expect(sent(0)).toEqual({
      due: TYPED_DUE,
      dueWas: SEEN_DUE,
      endsAt: TYPED_END,
      endsAtWas: SEEN_END,
    });
    expect([dueField().value, endField().value]).toEqual(['2999-02-14', '2999-08-01']);
    expect(onSaved).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent(1)).toEqual({
      due: TYPED_DUE,
      dueWas: now.due,
      endsAt: TYPED_END,
      endsAtWas: now.endsAt,
    });
  });

  it('shows their day in a field that was not touched, and does not send it', async () => {
    send.mockResolvedValueOnce({ kind: 'moved' });
    router.refresh.mockImplementationOnce(() => show({ due: THEIR_DUE, endsAt: SEEN_END }));
    renderInTheme(<Page />);
    fill(endField(), '2999-08-01');
    save();
    await says('it is 12 May 2999 now');
    expect(dueField().value).toBe('2999-05-12');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent(1)).toEqual({ endsAt: TYPED_END, endsAtWas: SEEN_END });
  });

  it.each([
    ['due date', dueField, '2999-01-14', '2999-05-12', { endsAt: TYPED_END, endsAtWas: THEIR_END }],
    ['end', endField, '2999-06-01', '2999-07-01', { due: TYPED_DUE, dueWas: THEIR_DUE }],
  ] as const)(
    'does not retry a reverted %s over a newer day',
    async (_, field, old, fresh, retry) => {
      send.mockResolvedValueOnce({ kind: 'moved' });
      router.refresh.mockImplementationOnce(() => show({ due: THEIR_DUE, endsAt: THEIR_END }));
      renderInTheme(<Page />);
      fill(dueField(), '2999-02-14');
      fill(endField(), '2999-08-01');
      fill(field(), old);
      save();
      await says('the due date is 12 May 2999 now');
      expect(field().value).toBe(fresh);
      save();
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(sent(1)).toEqual(retry);
    },
  );

  it('keeps an explicit request to clear both dates on retry', async () => {
    send.mockResolvedValueOnce({ kind: 'moved' });
    router.refresh.mockImplementationOnce(() => show({ due: THEIR_DUE, endsAt: THEIR_END }));
    renderInTheme(<Page />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Set a due date' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Access ends' }));
    save();
    await says('the due date is 12 May 2999 now');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent(1)).toEqual({
      due: { kind: 'none' },
      dueWas: THEIR_DUE,
      endsAt: null,
      endsAtWas: THEIR_END,
    });
  });

  it('does not say which day changed when the list no longer has them', async () => {
    await saveBothWhile({ due: SEEN_DUE, endsAt: SEEN_END }, 'These dates were changed');
  });
});

describe('a save whose answer was lost', () => {
  it('is sent again as it was, and claims nothing about somebody else', async () => {
    send.mockRejectedValueOnce(new Error('lost'));
    renderInTheme(<Page />);
    fill(dueField(), '2999-02-14');
    fill(endField(), '2999-08-01');
    save();
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).not.toMatch(/changed/);
    // The page may have been read again by then, with the lost save already stored.
    show({ due: TYPED_DUE, endsAt: TYPED_END });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent(1)).toEqual(sent(0));
  });
});
