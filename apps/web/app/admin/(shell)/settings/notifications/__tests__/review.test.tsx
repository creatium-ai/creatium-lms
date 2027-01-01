import type { AdminNotification } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { afterEach, expect, it, vi } from 'vitest';
import { navigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { findCoursesAction } from '../../../courses/_actions/actions';
import { cancelAction, listAction, sendAction } from '../actions';
import { heading, uncertain, write } from '../copy';
import { Notifications } from '../Notifications';
vi.hoisted(() => vi.resetModules());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  ...(await import('../../../../../../test/next-navigation')).navigationMock,
}));
vi.mock('../../../courses/_actions/actions', () => ({
  findAudiencesAction: vi.fn(),
  findCoursesAction: vi.fn(),
}));
vi.mock('../actions', () => ({ sendAction: vi.fn(), cancelAction: vi.fn(), listAction: vi.fn() }));

const scheduled: AdminNotification = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Training reminder',
  audience: { kind: 'team', name: 'Sales' },
  state: 'scheduled',
  recipients: 12,
  opened: 0,
  sendAt: new Date(Date.now() + 86400000).toISOString(),
};
const title = 'Safety check';
const message = 'Read the guide.';
const role = 'button';
const retry = 'Try again';
const cancel = 'Cancel notification';
const send = 'Send';
const latest = { items: [scheduled], nextCursor: null };
const state = { after: null, q: null };
const empty = { kind: 'rows' as const, state, rows: [], next: null, recovered: false };
const dialog = 'alertdialog';
const backLink = () => screen.getByRole('link', { name: heading });
const button = (name: string) => screen.getByRole(role, { name });

async function confirm(name: string) {
  await userEvent.click(button(name));
  const prompt = within(screen.getByRole(dialog));
  await userEvent.click(prompt.getByRole(role, { name }));
  await waitFor(() => expect(screen.queryByRole(dialog)).toBeNull());
}

function writeDraft(after: string | null = null) {
  const view = { ...empty, state: { ...state, after }, rows: [scheduled] };
  const result = renderInTheme(<Notifications view={view} />);
  fireEvent.click(button(write));
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
  fireEvent.change(screen.getByLabelText(/^Message/), { target: { value: message } });
  return result;
}

async function sendDraft(error: Error, after: string | null = null) {
  vi.mocked(sendAction).mockRejectedValueOnce(error);
  const result = writeDraft(after);
  await confirm(send);
  return result;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function openCourseAudience() {
  writeDraft();
  await userEvent.click(screen.getByRole('combobox', { name: /Send to/ }));
  await userEvent.click(await screen.findByRole('option', { name: 'People on a course' }));
  await userEvent.click(screen.getByRole(role, { name: /^Course/ }));
}

it.each([
  ['First aid', 'First  aid', '2026-02-10', 'created Feb 10, 2026'],
  ['Café', 'Cafe\u0301', '2026-01-10', 'ID 222222'],
])(
  'tells lookalike %s courses apart without changing the chosen title or ID',
  async (a, b, createdAt, hint) => {
    const id = '22222222-2222-4222-8222-222222222222';
    const items = [
      { id: scheduled.id, title: a, published: true, createdAt: '2026-01-10' },
      { id, title: b, published: true, createdAt },
    ];
    vi.mocked(findCoursesAction).mockResolvedValue({ kind: 'found', items, next: null });
    vi.mocked(sendAction).mockResolvedValue({ kind: 'sent' });
    vi.mocked(listAction).mockResolvedValue(latest);
    await openCourseAudience();
    const picked = await screen.findByRole('option', { name: new RegExp(hint) });
    const label = `${b} (${hint})`;
    expect(picked.textContent).toBe(label);
    await userEvent.click(picked);
    await confirm(send);
    expect(sendAction).toHaveBeenCalledWith({ title, message, audience: { kind: 'course', id } });
  },
);

it('names matching courses the same way in the picker and confirmation', async () => {
  const first = { id: scheduled.id, title: 'Safety', published: true, createdAt: '2026-01-10' };
  const id = '22222222-2222-4222-8222-222222222222';
  const second = { ...first, id, createdAt: '2026-02-10' };
  const sameDay = { ...first, title: 'Basics', id: 'course-000001' };
  const unique = { ...first, title: 'First aid', id: 'third' };
  const items = [first, second, unique, sameDay, { ...sameDay, id: 'course-000002' }];
  vi.mocked(findCoursesAction).mockResolvedValue({ kind: 'found', items, next: null });
  const option = 'option';
  await openCourseAudience();
  await screen.findByRole(option, { name: 'First aid' });
  expect(screen.getByRole(option, { name: 'Safety (created Jan 10, 2026)' })).toBeTruthy();
  expect(screen.getByRole(option, { name: 'Basics (ID 000001)' })).toBeTruthy();
  expect(screen.getByRole(option, { name: 'Basics (ID 000002)' })).toBeTruthy();
  const label = 'Safety (created Feb 10, 2026)';
  await userEvent.click(screen.getByRole(option, { name: label }));
  expect(screen.getByText(label)).toBeTruthy();
  await userEvent.click(button(send));
  expect(screen.getByRole(dialog, { name: 'Send to people on ' + label + '?' })).toBeTruthy();
});

it('keeps the draft without refreshing when an update removed the action', async () => {
  await sendDraft(new UnrecognizedActionError('no such action'));
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(screen.queryByText(uncertain)).toBeNull();
  expect(screen.getByDisplayValue(title)).toBeTruthy();
  expect(screen.getByDisplayValue(message)).toBeTruthy();
});

it('keeps the draft on a later page while the list is down and retries only the list', async () => {
  vi.mocked(listAction).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(latest);
  await sendDraft(new Error(), 'older');
  expect(navigation.replace).not.toHaveBeenCalled();
  expect(navigation.refresh).not.toHaveBeenCalled();
  expect(screen.getByText(uncertain)).toBeTruthy();
  expect(screen.getByDisplayValue(title)).toBeTruthy();
  const draft = screen.getByDisplayValue(message);
  expect(button(send).hasAttribute('disabled')).toBe(true);
  expect(screen.queryByText(scheduled.title)).toBeNull();
  await userEvent.click(button(retry));
  await screen.findByText(scheduled.title);
  expect(screen.getByDisplayValue(message)).toBe(draft);
  expect(listAction).toHaveBeenCalledTimes(2);
  expect(vi.mocked(listAction).mock.calls.at(-1)?.[0]).toBeUndefined();
  expect(sendAction).toHaveBeenCalledOnce();
  expect(navigation.refresh).not.toHaveBeenCalled();
});

it('keeps the warning after leaving the editor until the list is back', async () => {
  vi.mocked(listAction).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(latest);
  await sendDraft(new Error());
  await userEvent.click(backLink());
  expect(screen.queryByText(scheduled.title)).toBeNull();
  await userEvent.click(button(retry));
  expect(await screen.findByText(scheduled.title)).toBeTruthy();
});

it('hides the old list until the new one is here, also outside the editor', async () => {
  const answer = Promise.withResolvers<typeof latest>();
  vi.mocked(listAction).mockReturnValueOnce(answer.promise);
  await sendDraft(new Error());
  await userEvent.click(backLink());
  expect(screen.queryByText(scheduled.title)).toBeNull();
  expect(screen.getByText('Loading notifications')).toBeTruthy();
  answer.resolve(latest);
  expect(await screen.findByText(scheduled.title)).toBeTruthy();
});

it('keeps the current page when a cancellation and the first reload fail', async () => {
  const after = 'page+2';
  const view = { ...empty, state: { ...state, after }, rows: [scheduled] };
  vi.mocked(cancelAction).mockResolvedValueOnce(false);
  vi.mocked(listAction).mockResolvedValueOnce(null).mockResolvedValueOnce(latest);
  renderInTheme(<Notifications view={view} />);
  await userEvent.click(screen.getByText(scheduled.title));
  await confirm(cancel);
  await userEvent.click(await screen.findByRole(role, { name: retry }));
  expect(await screen.findByText(scheduled.title)).toBeTruthy();
  expect(vi.mocked(listAction).mock.calls).toEqual([[after], [after]]);
  expect(screen.getByLabelText('Notification pages')).toBeTruthy();
});

it('reads the list again when the answer to a cancellation is lost', async () => {
  vi.mocked(cancelAction).mockRejectedValueOnce(new Error());
  vi.mocked(listAction).mockResolvedValueOnce({ items: [], nextCursor: null });
  renderInTheme(<Notifications view={{ ...empty, rows: [scheduled] }} />);
  await userEvent.click(screen.getByText(scheduled.title));
  await confirm(cancel);
  expect(await screen.findByText(/Could not cancel/)).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(scheduled.title)).toBeNull());
  expect(document.activeElement).toBe(button(write));
});

it('focuses the editor back link when the canceled row disappears', async () => {
  vi.mocked(listAction).mockResolvedValueOnce(latest);
  vi.mocked(cancelAction).mockResolvedValueOnce(true);
  const { rerender } = await sendDraft(new Error());
  await userEvent.click(await screen.findByText(scheduled.title));
  await confirm(cancel);
  rerender(<Notifications view={empty} />);
  expect(screen.queryByText(scheduled.title)).toBeNull();
  const back = backLink();
  await waitFor(() => expect(document.activeElement).toBe(back));
});

it.each([
  [false, /Could not cancel/, 'alert'],
  [true, /Notification canceled/, 'status'],
] as const)(
  'shows the cancellation result in the editor when it returns %s',
  async (ok, text, kind) => {
    vi.mocked(cancelAction).mockResolvedValueOnce(ok);
    vi.mocked(listAction).mockResolvedValue(latest);
    await sendDraft(new Error());
    await userEvent.click(screen.getByText(scheduled.title));
    await confirm(cancel);
    expect(screen.getByText(text).closest(`[role="${kind}"]`)).toBeTruthy();
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(screen.getByDisplayValue(message)).toBeTruthy();
  },
);
