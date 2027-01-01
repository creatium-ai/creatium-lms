import type { AdminNotification } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { findAudiencesAction, findCoursesAction } from '../../../courses/_actions/actions';
import { sendAction, cancelAction, listAction } from '../actions';
import { reachAction } from '../audience-actions';
import { Notifications } from '../Notifications';
import { path, write } from '../copy';
vi.hoisted(() => vi.resetModules());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  ...(await import('../../../../../../test/next-navigation')).navigationMock,
}));
vi.mock('../../../courses/_actions/actions', () => ({
  findAudiencesAction: vi.fn(),
  findCoursesAction: vi.fn(),
}));
vi.mock('../audience-actions', () => ({ reachAction: vi.fn() }));
vi.mock('../actions', () => ({ sendAction: vi.fn(), cancelAction: vi.fn(), listAction: vi.fn() }));
const id = '11111111-1111-4111-8111-111111111111';
const title = 'Fire safety';
const message = 'Finish this week.';
const send = 'Send';
const cancel = 'Cancel notification';
const role = 'button';
const team = 'team';
const found = 'found';
const sent = 'sent';
const optionRole = 'option';
const state = { after: null, q: null };
const audience = { kind: team, name: 'Sales' } as const;
const counts = { recipients: 12, opened: 3, sendAt: new Date().toISOString() };
const row: AdminNotification = { id, title, audience, state: sent, ...counts };
const show = (rows: AdminNotification[] = [], next: string | null = null) =>
  renderInTheme(<Notifications view={{ kind: 'rows', rows, state, next, recovered: false }} />);
const button = (name: string | RegExp) => screen.getByRole(role, { name });
const type = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const dialogRole = 'alertdialog';
const dialog = (name?: string) => within(screen.getByRole(dialogRole, { name }));
const accept = (name?: string) => userEvent.click(dialog(name).getByRole(role, { name: send }));
const closed = () => waitFor(() => expect(screen.queryByRole(dialogRole)).toBeNull());
const titleField = /^Title/;
const messageField = /^Message/;
const choose = async (name: RegExp, option: string) => {
  await userEvent.click(screen.getByRole('combobox', { name }));
  await userEvent.click(await screen.findByRole(optionRole, { name: option }));
};
function writeOne() {
  show();
  fireEvent.click(button(write));
  type(titleField, title);
  type(messageField, message);
}
beforeEach(() => resetNavigation(path));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('shows who, when and how many opened it and goes to the next page', () => {
  show([row], 'next+1');
  const back = screen.getByRole('link', { name: 'Settings' });
  expect(back.getAttribute('href')).toBe('/admin/settings');
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByText(/Sales/)).toBeTruthy();
  expect(screen.getByText(/Today,/).getAttribute('datetime')).toBe(row.sendAt);
  expect(screen.getByText('3 of 12 opened')).toBeTruthy();
  expect(screen.queryByText(cancel)).toBeNull();
  fireEvent.click(button('Next'));
  expect(navigation.push).toHaveBeenCalledWith(path + '?after=next%2B1', { scroll: false });
});

it('asks before canceling and lets the admin keep a scheduled message', async () => {
  vi.mocked(cancelAction).mockResolvedValue(true);
  show([{ ...row, state: 'scheduled' }]);
  await userEvent.click(screen.getByText(title));
  await userEvent.click(button(cancel));
  expect(dialog('Cancel this notification?').getByText(title)).toBeTruthy();
  await userEvent.click(button('Keep it'));
  await closed();
  expect(document.activeElement).toBe(button(cancel));
  expect(cancelAction).not.toHaveBeenCalled();
  await userEvent.click(button(cancel));
  await userEvent.click(dialog().getByRole(role, { name: cancel }));
  await screen.findByText('Notification canceled.');
  expect(cancelAction).toHaveBeenCalledWith(id);
});

it('shows an empty list and returns focus after closing the form', async () => {
  show();
  expect(screen.getByText('No notifications yet')).toBeTruthy();
  fireEvent.click(button(write));
  expect(document.activeElement).toBe(screen.getByLabelText(titleField));
  fireEvent.click(screen.getByRole('link', { name: 'Notifications' }));
  await waitFor(() => expect(document.activeElement).toBe(button(write)));
});

it('offers a retry after a failed list read', () => {
  const problem = { kind: 'unavailable', reason: 'network' } as const;
  renderInTheme(<Notifications view={{ kind: 'problem', state, problem }} />);
  expect(button(/Try again/)).toBeTruthy();
});

it('previews the draft and counts characters only near each limit', () => {
  writeOne();
  expect(within(screen.getByLabelText('Notification preview')).getByText(message)).toBeTruthy();
  expect(screen.queryByText(/characters? left/)).toBeNull();
  type(titleField, 'a'.repeat(79));
  type(messageField, 'b'.repeat(290));
  expect(screen.getByText('1 character left')).toBeTruthy();
  expect(screen.getByText('10 characters left')).toBeTruthy();
});

it('asks once with the title and sends only once on a double press', async () => {
  vi.mocked(sendAction).mockResolvedValue({ kind: sent });
  writeOne();
  fireEvent.click(button(send));
  expect(dialog('Send to everyone?').getByText(title)).toBeTruthy();
  expect(sendAction).not.toHaveBeenCalled();
  const yes = dialog().getByRole(role, { name: send });
  fireEvent.click(yes);
  fireEvent.click(yes);
  await screen.findByText('Notification sent.');
  expect(sendAction).toHaveBeenCalledTimes(1);
  expect(sendAction).toHaveBeenCalledWith({ title, message, audience: { kind: 'everyone' } });
});

it('keeps the draft but refreshes the list only after a lost answer', async () => {
  vi.mocked(sendAction).mockResolvedValueOnce({ kind: 'limit' }).mockRejectedValueOnce(new Error());
  vi.mocked(listAction).mockResolvedValueOnce({ items: [row], nextCursor: null });
  writeOne();
  for (const words of [/20 notifications.*midnight UTC/, /Check the list/]) {
    expect(listAction).not.toHaveBeenCalled();
    await userEvent.click(button(send));
    await accept();
    await closed();
    expect((await screen.findByRole('alert')).textContent).toMatch(words);
    expect(screen.getByDisplayValue(message)).toBeTruthy();
    expect(screen.getByDisplayValue(title)).toBeTruthy();
  }
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(await screen.findByText(/of 12 opened/)).toBeTruthy();
  await userEvent.click(button(send));
  await accept('Send to everyone?');
  expect(sendAction).toHaveBeenCalledTimes(2);
  vi.mocked(sendAction).mockResolvedValue({ kind: sent });
  await accept('Check the list first. Send again?');
  await screen.findByText('Notification sent.');
  expect(sendAction).toHaveBeenCalledTimes(3);
});

it('uses teams alone and lets a linked course differ from the audience', async () => {
  vi.mocked(reachAction).mockResolvedValue({ published: true, recipients: 4, notOnCourse: 0 });
  const unit = { id, kind: 'unit', unitKind: team, name: 'East', path: '' } as const;
  const division = { ...unit, id: 'west', name: 'West', unitKind: 'division' } as const;
  const link = { id: 'other', title: 'Basics', published: true };
  const groups = { items: [], next: null };
  const units = { items: [division, unit], next: null };
  vi.mocked(findAudiencesAction).mockResolvedValue({ kind: found, groups, units });
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: found, items: [link], next: null });
  vi.mocked(sendAction).mockResolvedValue({ kind: sent });
  writeOne();
  await choose(/Send to/, 'A team');
  await userEvent.click(button(/^Team/));
  const east = await screen.findByRole(optionRole, { name: /East/ });
  expect(screen.queryByRole(optionRole, { name: /West/ })).toBeNull();
  await userEvent.click(east);
  expect(vi.mocked(findAudiencesAction).mock.calls[0]?.[1]).toMatchObject({ groups: 'skip' });
  await userEvent.click(button('Link a course'));
  await userEvent.click(button(/^Linked course/));
  await userEvent.click(await screen.findByRole(optionRole, { name: /Basics/ }));
  await userEvent.click(button(send));
  expect(dialog('Send to East?').queryByText(/linked course/)).toBeNull();
  await accept('Send to East?');
  const audience = { kind: team, id };
  expect(reachAction).toHaveBeenCalledExactlyOnceWith({ audience, courseId: link.id });
  expect(sendAction).toHaveBeenCalledWith({ title, message, audience, courseId: link.id });
});

async function sendWithLink(published: boolean) {
  const link = { id: 'other', title: 'Basics', published };
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: found, items: [link], next: null });
  vi.mocked(sendAction).mockResolvedValue({ kind: sent });
  writeOne();
  await userEvent.click(button('Link a course'));
  await userEvent.click(button(/^Linked course/));
  await userEvent.click(await screen.findByRole(optionRole, { name: /Basics/ }));
  await userEvent.click(button(send));
}
const draftCourse = 'The linked course is a draft. Nobody can open it until it is published.';
const missingPeople = (who: string) =>
  `Not on the linked course: ${who}. They get the message without the link.`;

it.each([
  [{ published: false, recipients: 12, notOnCourse: 0 }, [draftCourse]],
  [{ published: true, recipients: 12, notOnCourse: 3 }, [missingPeople('3 of 12 people')]],
  [
    { published: false, recipients: 1, notOnCourse: 1 },
    [draftCourse, missingPeople('1 of 1 person')],
  ],
  [null, ['We could not check who can open the linked course.']],
])('warns before sending when the check answers %j, and still sends', async (reach, warnings) => {
  vi.mocked(reachAction).mockResolvedValue(reach);
  await sendWithLink(true);
  const prompt = dialog('Send to everyone?');
  for (const warning of warnings) {
    expect(await prompt.findByText(warning)).toBeTruthy();
  }
  await accept('Send to everyone?');
  expect(sendAction).toHaveBeenCalledOnce();
});

it('waits with sending until the linked course is checked', async () => {
  let answer: (reach: null) => void = () => undefined;
  vi.mocked(reachAction).mockReturnValue(new Promise((done) => (answer = done)));
  await sendWithLink(true);
  await accept('Send to everyone?');
  expect(screen.getByText('Checking the linked course')).toBeTruthy();
  expect(sendAction).not.toHaveBeenCalled();
  answer(null);
  await screen.findByText(/could not check/);
  await accept('Send to everyone?');
  expect(sendAction).toHaveBeenCalledOnce();
});

it('schedules for course learners in local time', async () => {
  const picked = { id, title: 'Training', published: true };
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: found, items: [picked], next: null });
  vi.mocked(sendAction).mockResolvedValue({ kind: 'scheduled' });
  writeOne();
  await choose(/Send to/, 'People on a course');
  await userEvent.click(button(/^Course/));
  await userEvent.click(await screen.findByRole(optionRole, { name: /Training/ }));
  await choose(/When/, 'Schedule');
  const local = new Date(Date.now() + 86400000);
  local.setHours(14, 30, 0, 0);
  const wall = new Date(local.getTime() - local.getTimezoneOffset() * 60000);
  type(/Date and time/, wall.toISOString().slice(0, 16));
  expect(screen.getByText('2:30 PM')).toBeTruthy();
  await userEvent.click(button('Schedule'));
  const day = local.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The space before PM is a narrow one in some versions.
  const asked = screen.getByRole(dialogRole).querySelector('h2')?.textContent;
  expect(asked?.replace(/\s/g, ' ')).toBe(
    `Schedule for people on Training: ${day} at 2:30 PM (${zone})?`,
  );
  const question = dialog();
  await userEvent.click(question.getByRole(role, { name: 'Schedule' }));
  await screen.findByText('Notification scheduled.');
  const audience = { kind: 'course', id };
  const sendAt = local.toISOString();
  expect(sendAction).toHaveBeenCalledWith({ title, message, audience, sendAt });
});

it('opens the scheduled one the address asked for, where it stands in the list', async () => {
  const opened: AdminNotification = { ...row, state: 'scheduled' };
  const view = { kind: 'rows' as const, rows: [opened], state, next: null, recovered: false };
  renderInTheme(<Notifications view={view} opened={opened} />);
  const line = screen.getByText(title).closest('details');
  await waitFor(() => expect(line?.open).toBe(true));
  expect(line?.contains(document.activeElement)).toBe(true);
  expect(window.location.pathname + window.location.search).toBe(path);
});
