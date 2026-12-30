import type { AdminNotification } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { afterEach, expect, it, vi } from 'vitest';
import { navigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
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
const cancel = 'Cancel notification';
const send = 'Send';
const latest = { items: [scheduled], nextCursor: null };
const state = { after: null, q: null };
const empty = { kind: 'rows' as const, state, rows: [], next: null, recovered: false };
const dialog = 'alertdialog';
const button = (name: string) => screen.getByRole(role, { name });

async function confirm(name: string) {
  await userEvent.click(button(name));
  const prompt = within(screen.getByRole(dialog));
  await userEvent.click(prompt.getByRole(role, { name }));
  await waitFor(() => expect(screen.queryByRole(dialog)).toBeNull());
}

async function sendDraft(error: Error, after: string | null = null) {
  vi.mocked(sendAction).mockRejectedValueOnce(error);
  const view = { ...empty, state: { ...state, after }, rows: [scheduled] };
  const result = renderInTheme(<Notifications view={view} />);
  fireEvent.click(button(write));
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
  fireEvent.change(screen.getByLabelText(/^Message/), { target: { value: message } });
  await confirm(send);
  return result;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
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
  await userEvent.click(button('Try again'));
  await screen.findByText(scheduled.title);
  expect(screen.getByDisplayValue(message)).toBe(draft);
  expect(listAction).toHaveBeenCalledTimes(2);
  expect(sendAction).toHaveBeenCalledOnce();
  expect(navigation.refresh).not.toHaveBeenCalled();
});

it('keeps the warning after leaving the editor until the list is back', async () => {
  vi.mocked(listAction).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(latest);
  await sendDraft(new Error());
  await userEvent.click(screen.getByRole('link', { name: heading }));
  expect(screen.queryByText(scheduled.title)).toBeNull();
  await userEvent.click(button('Try again'));
  expect(await screen.findByText(scheduled.title)).toBeTruthy();
});

it('hides the old list until the new one is here, also outside the editor', async () => {
  const answer = Promise.withResolvers<typeof latest>();
  vi.mocked(listAction).mockReturnValueOnce(answer.promise);
  await sendDraft(new Error());
  await userEvent.click(screen.getByRole('link', { name: heading }));
  expect(screen.queryByText(scheduled.title)).toBeNull();
  expect(screen.getByText('Loading notifications')).toBeTruthy();
  answer.resolve(latest);
  expect(await screen.findByText(scheduled.title)).toBeTruthy();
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
  const back = screen.getByRole('link', { name: heading });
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
