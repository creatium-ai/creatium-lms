import type { Reminders, RemindersBody } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { changeRemindersAction } from '../actions';
import type { RemindersResult } from '../change';
import { RemindersCard } from '../RemindersCard';

vi.mock('../actions', () => ({ changeRemindersAction: vi.fn() }));
const action = vi.mocked(changeRemindersAction);

const ON = { enabled: true, managers: false, daysBefore: [7, 1], daysAfter: [1, 7] };
const NOTHING = { problem: null, notSent: 0, unsure: 0 };
const done = (body: unknown): RemindersResult => {
  const { was: _was, ...settings } = body as RemindersBody;
  return { kind: 'done', emails: { ...NOTHING, ...settings } };
};
const show = (current: Partial<Reminders> = {}) =>
  renderInTheme(<RemindersCard current={{ ...ON, ...NOTHING, ...current }} />);
const toggle = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Due date reminders' });
const managers = () =>
  screen.getByRole<HTMLInputElement>('checkbox', {
    name: 'Also email team managers once a week',
    description: 'They see who on their teams is late.',
  });
const isOn = () => toggle().checked || toggle().getAttribute('aria-checked') === 'true';
const boxes = (group: 'Before' | 'After') =>
  within(screen.getByRole('group', { name: `${group} the due date` }));
const box = (group: 'Before' | 'After', name: string) =>
  boxes(group).getByRole<HTMLInputElement>('checkbox', { name });
const ticked = (group: 'Before' | 'After') =>
  boxes(group)
    .getAllByRole<HTMLInputElement>('checkbox')
    .map(({ checked }) => checked);

beforeEach(() => {
  vi.resetAllMocks();
  action.mockImplementation((body) => Promise.resolve(done(body)));
});
afterEach(cleanup);

it('is only a switch while it is off, and shows the days once it is on', async () => {
  show({ enabled: false });
  expect(isOn()).toBe(false);
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(toggle());
  await vi.waitFor(() =>
    expect(action).toHaveBeenCalledWith({ ...ON, was: { ...ON, enabled: false } }),
  );
  expect(ticked('Before')).toEqual([false, true, true]);
  expect(ticked('After')).toEqual([true, true, false]);
  expect(managers().checked).toBe(false);
});

it('saves the choice to email team managers and keeps it while reminders are off', async () => {
  show();
  const weekly = { ...ON, managers: true };
  fireEvent.click(managers());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...weekly, was: ON }));
  fireEvent.click(toggle());
  const off = { ...weekly, enabled: false };
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...off, was: weekly }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...weekly, was: off }));
  expect(managers().checked).toBe(true);
  fireEvent.click(managers());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...ON, was: weekly }));
});

it('restores the saved manager choice when a change fails', async () => {
  show({ managers: true });
  action.mockResolvedValue({ kind: 'refused' });
  fireEvent.click(managers());
  expect(await screen.findByText(/may not change this/)).toBeTruthy();
  expect(managers().checked).toBe(true);
});

it('saves each day at once', async () => {
  show();
  fireEvent.click(box('After', '14 days'));
  const daysAfter = [1, 7, 14];
  await vi.waitFor(() => expect(action).toHaveBeenCalledWith({ ...ON, daysAfter, was: ON }));
  fireEvent.click(box('Before', '1 day'));
  await vi.waitFor(() =>
    expect(action).toHaveBeenLastCalledWith({
      ...{ ...ON, daysBefore: [7], daysAfter },
      was: { ...ON, daysAfter },
    }),
  );
});

it('keeps the days and manager choice ticked while a day is being saved', async () => {
  const first = Promise.withResolvers<RemindersResult>();
  action.mockReturnValueOnce(first.promise);
  show();
  fireEvent.click(box('Before', '14 days'));
  fireEvent.click(managers());
  fireEvent.click(box('After', '14 days'));
  fireEvent.click(box('After', '1 day'));
  expect(action).toHaveBeenCalledTimes(1);
  first.resolve(done({ ...ON, daysBefore: [14, 7, 1] }));
  await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  const wanted = { enabled: true, managers: true, daysBefore: [7, 1, 14], daysAfter: [7, 14] };
  const was = { ...ON, daysBefore: [14, 7, 1] };
  expect(action).toHaveBeenLastCalledWith({ ...wanted, was });
  expect(ticked('Before')).toEqual([true, true, true]);
  expect(ticked('After')).toEqual([false, true, true]);
  expect(managers().checked).toBe(true);
});

it('keeps at least one day, and offers no fourth', () => {
  show({ daysBefore: [30, 7, 1], daysAfter: [] });
  expect(box('Before', '14 days').disabled).toBe(true);
  expect(box('Before', '30 days').disabled).toBe(false);
  expect(box('After', '1 day').disabled).toBe(false);
  cleanup();
  show({ daysBefore: [7], daysAfter: [] });
  expect(box('Before', '7 days').disabled).toBe(true);
});

it.each([
  [{ kind: 'cannot_send' } as const, /can no longer send email/],
  [{ kind: 'refused' } as const, /may not change this/],
])('goes back when it was not saved, and says why: %j', async (result, words) => {
  action.mockResolvedValue(result);
  show();
  fireEvent.click(box('After', '14 days'));
  expect(await screen.findByText(words)).toBeTruthy();
  expect(box('After', '14 days').checked).toBe(false);
});

it('shows what a colleague changed meanwhile, and goes on from there', async () => {
  const now = { enabled: true, managers: false, daysBefore: [3], daysAfter: [] };
  action.mockResolvedValueOnce({ kind: 'changed', emails: { ...now, ...NOTHING } });
  show();
  fireEvent.click(box('After', '14 days'));
  expect(await screen.findByText(/Someone else changed the reminders/)).toBeTruthy();
  expect(ticked('Before')).toEqual([false, false, true, false]);
  expect(ticked('After')).toEqual([false, false, false]);
  fireEvent.click(box('After', '14 days'));
  await vi.waitFor(() =>
    expect(action).toHaveBeenLastCalledWith({ ...now, daysAfter: [14], was: now }),
  );
  expect(screen.queryByText(/Someone else changed/)).toBeNull();
});

it('is off when a colleague turned them off meanwhile', async () => {
  action.mockResolvedValueOnce({ kind: 'changed', emails: { ...ON, ...NOTHING, enabled: false } });
  show();
  fireEvent.click(box('Before', '14 days'));
  expect(await screen.findByText(/Someone else changed the reminders/)).toBeTruthy();
  expect(isOn()).toBe(false);
});

it('says so when no answer came', async () => {
  action.mockRejectedValue(new Error('offline'));
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(/No answer came back/)).toBeTruthy();
  expect(isOn()).toBe(true);
});

it('has no switch, and says why, while this LMS cannot send email', () => {
  show({ enabled: false, problem: 'no_email' });
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(/cannot send email yet/)).toBeTruthy();
});

it('says when reminders did not go out', () => {
  show({ notSent: 3 });
  expect(screen.getByText(/An email to 3 people has not gone out/)).toBeTruthy();
});

it('says so when it could not be read', () => {
  renderInTheme(<RemindersCard current={null} />);
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});
