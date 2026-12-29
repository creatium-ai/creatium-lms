import type { CourseEmails } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { changeCourseEmailsAction, readCourseEmailsAction } from '../actions';
import type { CourseEmailsResult } from '../change';
import { failureText } from '../copy';
import { CourseEmailsCard } from '../CourseEmailsCard';

vi.mock('../actions', () => ({
  changeCourseEmailsAction: vi.fn(),
  readCourseEmailsAction: vi.fn(),
}));
const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const action = vi.mocked(changeCourseEmailsAction);

const OFF: CourseEmails = { enabled: false, problem: null, notSent: 0, unsure: 0 };
const show = (current: Partial<CourseEmails> = {}) =>
  renderInTheme(<CourseEmailsCard current={{ ...OFF, ...current }} />);
const toggle = () => screen.getByRole<HTMLInputElement>('switch', { name: 'Course emails' });
const isOn = () => toggle().checked || toggle().getAttribute('aria-checked') === 'true';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it('is off, says what it is about, and saves at once', async () => {
  action.mockResolvedValue({ kind: 'done', emails: { ...OFF, enabled: true } });
  show();
  expect(isOn()).toBe(false);
  expect(screen.getByText(/Only for courses they get while this is on/)).toBeTruthy();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(action).toHaveBeenCalledWith({ enabled: true }));
  expect(isOn()).toBe(true);
});

it.each([
  [{ kind: 'cannot_send' } as const, /can no longer send email/],
  [{ kind: 'refused' } as const, /may not change this/],
])('goes back when it was not saved, and says why: %j', async (result, words) => {
  action.mockResolvedValue(result);
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(words)).toBeTruthy();
  expect(isOn()).toBe(false);
});

const read = vi.mocked(readCourseEmailsAction);

it('keeps focus and blocks repeat changes until a refused save restores the switch', async () => {
  const user = userEvent.setup();
  const save = Promise.withResolvers<CourseEmailsResult>();
  action.mockReturnValueOnce(save.promise);
  show();
  await user.tab();
  await user.keyboard(' ');
  expect(document.activeElement).toBe(toggle());
  expect(isOn()).toBe(true);
  expect(screen.getByText(/Saving/).getAttribute('aria-live')).toBe('polite');
  expect(toggle().getAttribute('aria-disabled')).toBe('true');
  await user.keyboard('{Enter}');
  await user.click(toggle());
  expect(action).toHaveBeenCalledTimes(1);
  expect(isOn()).toBe(true);

  save.resolve({ kind: 'refused' });
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(/Saving/)).toBeNull();
  expect(isOn()).toBe(false);
  expect(document.activeElement).toBe(toggle());
  action.mockResolvedValueOnce({ kind: 'done', emails: { ...OFF, enabled: true } });
  await user.keyboard('{Enter}');
  expect(action).toHaveBeenCalledTimes(2);
  expect(isOn()).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(toggle().getAttribute('aria-disabled')).not.toBe('true');
});

it('keeps the switch in place while checking a lost answer with email unavailable', async () => {
  const check = Promise.withResolvers<CourseEmails>();
  action.mockResolvedValueOnce({ kind: 'unreachable' });
  read.mockReturnValueOnce(check.promise);
  show({ enabled: true, problem: 'no_email' });
  const user = userEvent.setup();
  await user.tab();
  await user.keyboard('{Enter}');
  expect(read).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(toggle());
  expect(screen.getByText(/Saving/)).toBeTruthy();
  await user.keyboard(' ');
  expect(action).toHaveBeenCalledTimes(1);

  check.resolve({ ...OFF, enabled: true, problem: 'no_email' });
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(/Saving/)).toBeNull();
  expect(isOn()).toBe(true);
  expect(document.activeElement).toBe(toggle());
});

const LOST = [
  ['no answer came from the LMS', () => action.mockResolvedValue({ kind: 'unreachable' })],
  ['the call itself was cut', () => action.mockRejectedValue(new Error('offline'))],
] as const;

it.each(LOST)('shows that it was saved after all, when %s', async (_case, lose) => {
  lose();
  read.mockResolvedValue({ ...OFF, enabled: true });
  show();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(read).toHaveBeenCalled());
  await vi.waitFor(() => expect(isOn()).toBe(true));
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each(LOST)('shows what is saved, and that the change is not, when %s', async (_case, lose) => {
  lose();
  read.mockResolvedValue(OFF);
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(/The switch shows what is saved now/)).toBeTruthy();
  expect(isOn()).toBe(false);
});

// A gateway that answers with a page of its own may have passed the change on.
const BROKEN = { kind: 'failed', requestId: 'r-1' } as const;

it('shows that it was saved, when a gateway answered in place of the LMS', async () => {
  action.mockResolvedValue(BROKEN);
  read.mockResolvedValue({ ...OFF, enabled: true });
  show();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(read).toHaveBeenCalled());
  await vi.waitFor(() => expect(isOn()).toBe(true));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('says that it could not be saved only after reading that it is not', async () => {
  action.mockResolvedValue(BROKEN);
  read.mockResolvedValue(OFF);
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(failureText(BROKEN))).toBeTruthy();
  expect(read).toHaveBeenCalled();
  expect(isOn()).toBe(false);
});

it.each([
  ['nothing can be read either', () => read.mockResolvedValue(null)],
  ['that call is cut too', () => read.mockRejectedValue(new Error('offline'))],
])('has no switch that claims either, when %s', async (_case, lose) => {
  action.mockRejectedValue(new Error('offline'));
  lose();
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(/is not known/)).toBeTruthy();
  expect(screen.queryByRole('switch')).toBeNull();
  // Drawing it anew at once would take the message away, while the LMS is down.
  expect(router.refresh).not.toHaveBeenCalled();
  cleanup();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('leaves the pages kept for Back alone where it is known what is saved', async () => {
  action.mockResolvedValue({ kind: 'done', emails: { ...OFF, enabled: true } });
  show();
  fireEvent.click(toggle());
  await vi.waitFor(() => expect(isOn()).toBe(true));
  cleanup();
  expect(router.refresh).not.toHaveBeenCalled();
});

it.each([
  ['no_email', /cannot send email yet/],
  ['no_web_address', /does not know its own web address/],
] as const)('has no switch, and says why, with %s', (problem, words) => {
  show({ problem });
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(words)).toBeTruthy();
});

it('can still be turned off while email is gone', () => {
  show({ problem: 'no_email', enabled: true });
  expect(isOn()).toBe(true);
});

it('says when emails did not go out', () => {
  show({ enabled: true, notSent: 3 });
  expect(screen.getByText(/An email to 3 people has not gone out/)).toBeTruthy();
});

it('says when emails may not have arrived, in words of their own', () => {
  show({ enabled: true, unsure: 40 });
  expect(screen.getByText('An email to 40 people may not have arrived in the last 7 days.'));
  expect(screen.queryByText(/has not gone out/)).toBeNull();
});

it('says so when it could not be read', () => {
  renderInTheme(<CourseEmailsCard current={null} />);
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});
