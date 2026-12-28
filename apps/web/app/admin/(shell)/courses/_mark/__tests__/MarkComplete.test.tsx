import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { MarkResult } from '../../_actions/mark';
import { MarkComplete } from '../MarkComplete';
import { dayOf } from '../model';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const REASON = 'Attended the class on site';
const onMarked = vi.fn();
const onClose = vi.fn();

const show = (answer: MarkResult | Error) => {
  const send = vi.fn(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  );
  renderInTheme(
    <MarkComplete
      name="Grace Mbeki"
      now={null}
      send={send}
      onMarked={onMarked}
      onClose={onClose}
    />,
  );
  return send;
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Mark as complete' }));
    await Promise.resolve();
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('marking somebody as complete', () => {
  it('starts at today, and sends the day with the reason', async () => {
    const send = show({ kind: 'done', completedAt: null });
    expect(screen.getByRole('dialog', { name: 'Mark Grace Mbeki as complete?' })).toBeTruthy();
    type('Reason', REASON);
    await save();
    expect(send).toHaveBeenCalledWith({ day: dayOf(new Date()), reason: REASON }, null);
    expect(onMarked).toHaveBeenCalledOnce();
  });

  it('says that the reason stays, before it is written', () => {
    show({ kind: 'done', completedAt: null });
    expect(screen.getByRole('dialog').textContent).toContain('It stays in the audit log for good.');
  });

  it('asks for a reason and for a day that is not to come, only once saving was tried', async () => {
    const send = show({ kind: 'done', completedAt: null });
    type('Completed on', '2099-01-01');
    expect(screen.queryByText('Say why, in one line.')).toBeNull();
    await save();
    expect(screen.getByText('Say why, in one line.')).toBeTruthy();
    expect(screen.getByText('Choose a date from January 1, 2000 through today.')).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('sets and explains the earliest allowed completion date', async () => {
    const send = show({ kind: 'done', completedAt: null });
    const day = screen.getByLabelText<HTMLInputElement>('Completed on');
    type('Completed on', '1999-12-31');
    type('Reason', REASON);
    await save();
    expect(day.min).toBe('2000-01-01');
    expect(screen.getByText('Choose a date from January 1, 2000 through today.')).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it.each<[MarkResult | Error, RegExp]>([
    [{ kind: 'conflict' }, /Grace Mbeki has completed the course by themselves/],
    [{ kind: 'to_come' }, /Choose a date from January 1, 2000 through today\./],
    [{ kind: 'gone' }, /no longer have this course/],
    [new Error('offline'), /./],
  ])('keeps what was typed when it was not saved, and says why', async (answer, words) => {
    show(answer);
    type('Reason', REASON);
    await save();
    expect(screen.getByRole('alert').textContent).toMatch(words);
    expect(screen.getByLabelText<HTMLInputElement>('Reason').value).toBe(REASON);
    expect(onMarked).not.toHaveBeenCalled();
  });
});
