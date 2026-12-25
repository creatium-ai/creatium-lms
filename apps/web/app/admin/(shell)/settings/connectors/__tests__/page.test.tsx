import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ConnectorAppState } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { renderInTheme } from '../../../../../../test/render';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fetchConnectorApps } from '../../../../../_api/connector-apps';
import { loadMe } from '../../../../../_api/me';
import { UNREACHABLE } from '../../../people/_copy/reasons';
import { turnOffAction, turnOnAction } from '../_actions/actions';
import ConnectorsPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/connector-apps', () => ({ fetchConnectorApps: vi.fn() }));
vi.mock('../_actions/actions', () => ({
  turnOnAction: vi.fn(),
  turnOffAction: vi.fn(),
}));

const RETURN_URL = 'https://lms.example.test/connections/return';
const drive: ConnectorAppState = {
  provider: 'google_drive',
  name: 'Google Drive',
  returnUrl: RETURN_URL,
  clientId: null,
  readyMade: false,
  uses: null,
  savedAt: null,
  people: 0,
  lastSyncedAt: null,
};
const added = {
  uses: 'own',
  clientId: 'client',
  savedAt: '2026-12-01T09:00:00.000Z',
  people: 3,
} as const;
const jira: ConnectorAppState = { ...drive, provider: 'jira', name: 'Jira' };

const answer = (first: Partial<ConnectorAppState> = {}, second: typeof first = {}) =>
  vi.mocked(fetchConnectorApps).mockResolvedValue({
    ok: true,
    data: {
      items: [
        { ...drive, ...first },
        { ...jira, ...second },
      ],
    },
  });
const open = async () => renderInTheme(await ConnectorsPage());
const card = (name: string) => within(screen.getByText(name).closest('li') as HTMLElement);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (source: string, action: string) => {
  click(`Actions for ${source}`);
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
};
const confirm = () =>
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('admin'));
});
afterEach(cleanup);

describe('what the page shows', () => {
  it('has a card per app: how a connected one is doing, or a button to connect it', async () => {
    answer(added);
    await open();
    expect(card('Google Drive').getByText('Open to learners')).toBeTruthy();
    expect(card('Google Drive').getByText('3 people')).toBeTruthy();
    expect(card('Google Drive').queryByRole('button', { name: /^Connect/ })).toBeNull();
    expect(card('Jira').getByRole('button', { name: 'Connect Jira' })).toBeTruthy();
    expect(card('Jira').queryByRole('button', { name: /^Actions/ })).toBeNull();
  });

  it('is named after its tab, and says the sources only read', async () => {
    answer(added);
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connectors');
    expect(screen.getByText(/All of them only read\.$/)).toBeTruthy();
  });

  it('says what the server still needs when nobody could sign in', async () => {
    vi.mocked(fetchConnectorApps).mockResolvedValue({ ok: true, data: { items: [] } });
    await open();
    expect(screen.getByText('No apps yet')).toBeTruthy();
    expect(screen.getByText(/needs a return address on the server first/)).toBeTruthy();
  });

  it.each<[ApiFailure, string]>([
    [{ kind: 'not_found' }, 'Connectors are off on this server'],
    [{ kind: 'unavailable', reason: 'network' }, 'We could not reach the server'],
  ])('says why there is no list for %j', async (failure, title) => {
    vi.mocked(fetchConnectorApps).mockResolvedValue({ ok: false, ...failure });
    await open();
    expect(screen.getByText(title)).toBeTruthy();
  });
});

describe('connecting an app', () => {
  it('shows the return address, sends the app and says learners can connect it', async () => {
    answer();
    vi.mocked(turnOnAction).mockResolvedValue({ kind: 'done' });
    await open();
    click('Connect Google Drive');
    // A phone's card has no room to say it.
    const form = within(screen.getByRole('dialog'));
    expect(form.getByText(/names of files they opened lately\.$/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Return address').value).toBe(RETURN_URL);
    expect(screen.getByLabelText<HTMLInputElement>('Client secret').type).toBe('password');
    type('Client ID', 'client');
    type('Client secret', 'word');
    click('Connect');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(turnOnAction).toHaveBeenCalledWith('google_drive', null, {
      clientId: 'client',
      clientSecret: 'word',
    });
    expect(screen.getByRole('status').textContent).toBe(
      'Google Drive is added. Learners can connect it.',
    );
    // The button that opened the form is gone, so the keyboard goes on from the message.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')));
  });

  it('keeps what was typed and says why it was not saved', async () => {
    answer(added);
    vi.mocked(turnOnAction).mockResolvedValue({ kind: 'invalid' });
    await open();
    choose('Google Drive', 'Edit');
    type('Client ID', 'two words');
    click('Save');
    expect((await screen.findByRole('alert')).textContent).toMatch(/without spaces/);
    expect(screen.getByLabelText<HTMLInputElement>('Client ID').value).toBe('two words');
  });

  it('says it may have been saved when no answer came back', async () => {
    answer();
    vi.mocked(turnOnAction).mockRejectedValue(new Error('offline'));
    await open();
    click('Connect Google Drive');
    type('Client ID', 'client');
    type('Client secret', 'word');
    click('Connect');
    expect((await screen.findByRole('alert')).textContent).toContain(UNREACHABLE);
  });
});

describe('removing a source', () => {
  it('says who is disconnected before it does anything', async () => {
    answer(added);
    vi.mocked(turnOffAction).mockResolvedValue({ kind: 'done' });
    await open();
    choose('Google Drive', 'Remove');
    expect(screen.getByText(/3 people will be disconnected/)).toBeTruthy();
    expect(turnOffAction).not.toHaveBeenCalled();
    confirm();
    expect(await screen.findByText('Google Drive is removed.')).toBeTruthy();
    expect(turnOffAction).toHaveBeenCalledWith('google_drive', added.savedAt);
  });

  it('keeps the dialog open when another admin changed it meanwhile', async () => {
    answer(added);
    vi.mocked(turnOffAction).mockResolvedValue({ kind: 'changed' });
    await open();
    choose('Google Drive', 'Remove');
    confirm();
    expect(await screen.findByText(/Someone else changed or removed this/)).toBeTruthy();
    expect(screen.queryByText('Google Drive is removed.')).toBeNull();
  });

  it('says it may have been removed when no answer came back', async () => {
    answer(added);
    vi.mocked(turnOffAction).mockRejectedValue(new Error('offline'));
    await open();
    choose('Google Drive', 'Remove');
    confirm();
    expect(await screen.findByText(UNREACHABLE)).toBeTruthy();
  });
});
