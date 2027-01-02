import type { Reminders, RemindersBody } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { changeRemindersAction, readRemindersAction } from '../actions';
import type { RemindersResult } from '../change';
import { RemindersCard } from '../RemindersCard';

vi.mock('../actions', () => ({ changeRemindersAction: vi.fn(), readRemindersAction: vi.fn() }));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const action = vi.mocked(changeRemindersAction);
const read = vi.mocked(readRemindersAction);

const ON = {
  ...{ enabled: true, managers: false, completions: false },
  ...{ daysBefore: [7, 1], daysAfter: [1, 7] },
};
const NOTHING = { problem: null, notSent: 0, unsure: 0 };
const done = (body: unknown): RemindersResult => {
  const { was: _was, ...settings } = body as RemindersBody;
  return { kind: 'done', emails: { ...NOTHING, ...settings } };
};
const show = (current: Partial<Reminders> = {}) =>
  renderInTheme(<RemindersCard current={{ ...ON, ...NOTHING, ...current }} />);
const toggle = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Due date reminders' });
const weekly = (name: string, description: string) =>
  within(
    screen.getByRole('group', { name: 'Weekly emails to team managers' }),
  ).getByRole<HTMLInputElement>('checkbox', { name, description });
const managers = () =>
  weekly('Who is late', 'Team members with overdue courses. If no one is late, no email is sent.');
const finished = () =>
  weekly(
    'Who finished a course',
    'Team members who finished a course last week, and the day. If no one did, no email is sent.',
  );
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
  read.mockResolvedValue({ ...NOTHING, ...ON });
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
  expect(ticked('Before')).toEqual([true, false, true, false]);
  expect(ticked('After')).toEqual([true, false, true, false]);
  expect(managers().checked).toBe(false);
  expect(finished().checked).toBe(false);
});

it('saves the choice of who finished apart from the one of who is late', async () => {
  show();
  fireEvent.click(finished());
  const on = { ...ON, completions: true };
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...on, was: ON }));
  expect([managers().checked, finished().checked]).toEqual([false, true]);
  fireEvent.click(managers());
  const both = { ...on, managers: true };
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...both, was: on }));
  fireEvent.click(finished());
  await vi.waitFor(() =>
    expect(action).toHaveBeenLastCalledWith({ ...both, completions: false, was: both }),
  );
  expect([managers().checked, finished().checked]).toEqual([true, false]);
});

it('shows that who finished was not saved after a lost answer, and lets it be tried again', async () => {
  show();
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  fireEvent.click(finished());
  expect(await screen.findByText(/so it may not be saved/)).toBeTruthy();
  expect(finished().checked).toBe(false);
  fireEvent.click(finished());
  await vi.waitFor(() => expect(finished().checked).toBe(true));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('saves the choice to email team managers and keeps it while reminders are off', async () => {
  show();
  const weeklyOn = { ...ON, managers: true };
  fireEvent.click(managers());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...weeklyOn, was: ON }));
  fireEvent.click(toggle());
  const off = { ...weeklyOn, enabled: false };
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...off, was: weeklyOn }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...weeklyOn, was: off }));
  expect(managers().checked).toBe(true);
  fireEvent.click(managers());
  await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith({ ...ON, was: weeklyOn }));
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
      ...ON,
      daysBefore: [7],
      daysAfter,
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
  const wanted = { ...ON, managers: true, daysBefore: [7, 1, 14], daysAfter: [7, 14] };
  const was = { ...ON, daysBefore: [14, 7, 1] };
  expect(action).toHaveBeenLastCalledWith({ ...wanted, was });
  expect(ticked('Before')).toEqual([true, false, true, true]);
  expect(ticked('After')).toEqual([false, false, true, true]);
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
  const now = { ...ON, managers: true, daysBefore: [3], daysAfter: [] };
  action.mockResolvedValueOnce({ kind: 'changed', emails: { ...now, ...NOTHING } });
  show();
  fireEvent.click(box('After', '14 days'));
  expect(
    await screen.findByText(/The reminders were changed since you opened this page/),
  ).toBeTruthy();
  expect(managers().checked).toBe(true);
  expect(ticked('Before')).toEqual([false, true, false, false]);
  expect(ticked('After')).toEqual([false, false, false, false]);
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
  expect(
    await screen.findByText(/The reminders were changed since you opened this page/),
  ).toBeTruthy();
  expect(isOn()).toBe(false);
});

const LOST: [string, () => Promise<RemindersResult>][] = [
  ['the call never left', () => Promise.reject(new Error('offline'))],
  ['no answer came', () => Promise.resolve({ kind: 'unreachable' })],
  ['a gateway answered', () => Promise.resolve({ kind: 'failed' })],
];

it.each(LOST)('shows that it was saved after all, when %s', async (_case, lose) => {
  const saved = { ...ON, daysAfter: [1, 7, 14] };
  action.mockImplementationOnce(lose);
  read.mockResolvedValueOnce({ ...NOTHING, ...saved });
  show();
  fireEvent.click(box('After', '14 days'));
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  fireEvent.click(box('After', '1 day'));
  // The next change goes on from what is saved, so it is not refused as a colleague's.
  await vi.waitFor(() =>
    expect(action).toHaveBeenLastCalledWith({ ...ON, daysAfter: [7, 14], was: saved }),
  );
  expect(ticked('After')).toEqual([false, false, true, true]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps what was ticked meanwhile when an unanswered change was saved, in the order of the API', async () => {
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  const saved = { ...ON, daysBefore: [14, 7, 1] };
  read.mockResolvedValueOnce({ ...NOTHING, ...saved });
  show();
  fireEvent.click(box('Before', '14 days'));
  fireEvent.click(box('After', '14 days'));
  await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  const wanted = { ...ON, daysBefore: [7, 1, 14], daysAfter: [1, 7, 14] };
  expect(action).toHaveBeenLastCalledWith({ ...wanted, was: saved });
  await vi.waitFor(() => expect(ticked('After')).toEqual([true, false, true, true]));
  expect(ticked('Before')).toEqual([true, false, true, true]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each<[string, RemindersResult, RegExp]>([
  ['no answer came', { kind: 'unreachable' }, /so it may not be saved\. Reload the page to check/],
  ['it failed', { kind: 'failed' }, /could not be saved/i],
])('shows what is saved, and that the change may not be, when %s', async (_case, result, words) => {
  action.mockResolvedValueOnce(result);
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(words)).toBeTruthy();
  expect(isOn()).toBe(true);
  expect(ticked('After')).toEqual([true, false, true, false]);
});

it('warns when the manager choice is still off after a lost response', async () => {
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  show();
  fireEvent.click(managers());
  expect(await screen.findByText(/so it may not be saved\. Reload the page to check/)).toBeTruthy();
  expect(managers().checked).toBe(false);
});

it.each<[string, () => Promise<null>]>([
  ['cannot be read', () => Promise.resolve(null)],
  ['cannot be asked for', () => Promise.reject(new Error('offline'))],
])('shows no switch and no days when what is saved %s', async (_case, unread) => {
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  read.mockImplementationOnce(unread);
  show();
  fireEvent.click(box('After', '14 days'));
  expect(await screen.findByText(/how the reminders are saved is not known/)).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  // Drawing it anew at once would take the message away, while the LMS is down.
  expect(router.refresh).not.toHaveBeenCalled();
  cleanup();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('has Back read what is saved, also when the admin left before that was known', async () => {
  const reading = Promise.withResolvers<null>();
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  read.mockReturnValueOnce(reading.promise);
  show();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  cleanup();
  expect(router.refresh).not.toHaveBeenCalled();
  reading.resolve(null);
  await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
});

it('leaves the pages kept for Back alone where it is known what is saved', async () => {
  show();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(isOn()).toBe(false));
  cleanup();
  expect(router.refresh).not.toHaveBeenCalled();
});

it('has no switch, and says why, while this LMS cannot send email', () => {
  show({ enabled: false, problem: 'no_email' });
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(/cannot send email yet/)).toBeTruthy();
});

it('offers only to turn them off while they are on and no email can go out', () => {
  show({ problem: 'no_email' });
  expect(toggle().disabled).toBe(false);
  expect(managers().disabled).toBe(true);
  expect(finished().disabled).toBe(true);
  for (const group of ['Before', 'After'] as const) {
    const all = boxes(group).getAllByRole<HTMLInputElement>('checkbox');
    expect(all.map(({ disabled }) => disabled)).toEqual([true, true, true, true]);
  }
});

it('can stop weekly emails while mail is unavailable, but cannot restart them', async () => {
  show({ managers: true, problem: 'no_email' });
  expect(managers().disabled).toBe(false);
  fireEvent.click(managers());
  await vi.waitFor(() =>
    expect(action).toHaveBeenCalledWith({ ...ON, was: { ...ON, managers: true } }),
  );
  expect(managers().checked).toBe(false);
  expect(managers().disabled).toBe(true);
  expect(isOn()).toBe(true);
});

it('keeps the days apart from a note above them, and moves nothing without one', () => {
  const space = () => {
    const days = screen.getByRole('group', { name: /^Before/ }).parentElement!;
    return getComputedStyle(days).marginTop || '0px';
  };
  show();
  expect(space()).toBe('0px');
  cleanup();
  show({ problem: 'no_email' });
  expect(space()).toBe('20px');
});

it('says when reminders did not go out', () => {
  show({ notSent: 3 });
  expect(screen.getByText(/An email to 3 people has not gone out/)).toBeTruthy();
});

it('says so when it could not be read', () => {
  renderInTheme(<RemindersCard current={null} />);
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});

it('keeps nonstandard saved days and offers three days before and after', async () => {
  show({ daysBefore: [30, 7, 1], daysAfter: [] });
  expect(box('Before', '30 days').checked).toBe(true);
  expect(box('Before', '3 days').disabled).toBe(true);
  fireEvent.click(box('After', '3 days'));
  await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  expect(action.mock.calls[0]?.[0]).toMatchObject({ daysBefore: [30, 7, 1], daysAfter: [3] });
});

it('previews sample courses without links or a settings change', async () => {
  show();
  const see = screen.getByRole('button', { name: 'See the learner email' });
  see.focus();
  fireEvent.click(see);
  const dialog = await screen.findByRole('dialog', { name: 'Reminder email preview' });
  const sample = within(dialog);
  expect(sample.getByText('Hi Amira,')).toBeTruthy();
  expect(sample.getByText('You have 3 courses to complete at Northwind Learning.')).toBeTruthy();
  expect(sample.getByText('Code of conduct')).toBeTruthy();
  expect(sample.getByText('Was due yesterday · December 26, 2026')).toBeTruthy();
  expect(sample.getByText('Due tomorrow · December 28, 2026')).toBeTruthy();
  expect(sample.getByText('Due in 3 days · December 30, 2026')).toBeTruthy();
  expect(sample.queryByText('Open my courses')).toBeNull();
  expect(dialog.textContent).toContain('This is an automated message. Please do not reply.');
  expect(dialog.textContent).toContain(
    "You're receiving this because you have an account at Northwind Learning.",
  );
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(3);
  expect(within(dialog).queryByRole('link')).toBeNull();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(see);
  expect(action).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});
