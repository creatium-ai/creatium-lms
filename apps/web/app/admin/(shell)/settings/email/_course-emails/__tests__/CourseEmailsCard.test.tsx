import type { CourseEmails } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { changeCourseEmailsAction } from '../actions';
import { CourseEmailsCard } from '../CourseEmailsCard';

vi.mock('../actions', () => ({ changeCourseEmailsAction: vi.fn() }));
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

it('says so when no answer came', async () => {
  action.mockRejectedValue(new Error('offline'));
  show();
  fireEvent.click(toggle());
  expect(await screen.findByText(/No answer came back/)).toBeTruthy();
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
