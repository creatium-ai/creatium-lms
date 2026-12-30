import type { AdminNotification } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { afterEach, expect, it, vi } from 'vitest';
import { navigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { cancelAction, sendAction } from '../actions';
import { uncertain, write } from '../copy';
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
vi.mock('../actions', () => ({ sendAction: vi.fn(), cancelAction: vi.fn() }));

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
const dialog = 'alertdialog';
const button = (name: string) => screen.getByRole(role, { name });

async function confirm(name: string) {
  await userEvent.click(button(name));
  const prompt = within(screen.getByRole(dialog));
  await userEvent.click(prompt.getByRole(role, { name }));
  await waitFor(() => expect(screen.queryByRole(dialog)).toBeNull());
}

async function sendDraft(error: Error) {
  vi.mocked(sendAction).mockRejectedValueOnce(error);
  const state = { after: null, q: null };
  const view = { state, rows: [scheduled], next: null, recovered: false };
  renderInTheme(<Notifications view={{ ...view, kind: 'rows' }} />);
  fireEvent.click(button(write));
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
  fireEvent.change(screen.getByLabelText(/^Message/), { target: { value: message } });
  await confirm('Send');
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

it.each([
  [false, /Could not cancel/, 'alert'],
  [true, /Notification canceled/, 'status'],
] as const)(
  'shows the cancellation result in the editor when it returns %s',
  async (ok, text, kind) => {
    vi.mocked(cancelAction).mockResolvedValueOnce(ok);
    await sendDraft(new Error());
    await userEvent.click(screen.getByText(scheduled.title));
    await confirm('Cancel notification');
    expect(screen.getByText(text).closest(`[role="${kind}"]`)).toBeTruthy();
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(screen.getByDisplayValue(message)).toBeTruthy();
  },
);
