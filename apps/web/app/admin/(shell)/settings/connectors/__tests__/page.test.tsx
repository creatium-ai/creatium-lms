import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ConnectorAppState } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { renderInTheme } from '../../../../../../test/render';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { fetchConnectorApps } from '../../../../../_api/connector-apps';
import { loadMe } from '../../../../../_api/me';
import { UNREACHABLE } from '../../../people/_copy/reasons';
import { turnOffAction, turnOnAction, turnOnReadyMadeAction } from '../_actions/actions';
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
  turnOnReadyMadeAction: vi.fn(),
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
  refused: false,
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

  it.each<[string, Partial<ConnectorAppState>, boolean]>([
    ['its own app', { ...added, refused: true }, true],
    [
      'the ready-made app',
      { ...added, uses: 'ready_made', clientId: null, readyMade: true, refused: true },
      false,
    ],
  ])('says so when the provider refuses %s', async (_, state, canFix) => {
    answer(state, added);
    await open();
    const refusedOne = card('Google Drive');
    expect(refusedOne.getByText('Not working')).toBeTruthy();
    expect(refusedOne.queryByText('Open to learners')).toBeNull();
    expect(refusedOne.queryByText('Check the secret') !== null).toBe(canFix);
    expect(card('Jira').getByText('Open to learners')).toBeTruthy();
    expect(card('Jira').queryByText('Check the secret')).toBeNull();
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
  it('sends the app and says learners can connect it', async () => {
    answer();
    vi.mocked(turnOnAction).mockResolvedValue({ kind: 'done' });
    await open();
    click('Connect Google Drive');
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
      'Google Drive is added. Connect your own account to check that it works.',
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

  it.each([
    ['client_id_too_long', 'Client ID'],
    ['client_secret_too_long', 'Client secret'],
  ] as const)('names the field when the action reports %s', async (kind, label) => {
    answer(added);
    vi.mocked(turnOnAction).mockResolvedValue({ kind });
    await open();
    choose('Google Drive', 'Edit');
    click('Save');
    expect((await screen.findByRole('alert')).textContent).toBe(`${label} is too long.`);
  });

  it('says that a refused app is tried again once it is saved', async () => {
    answer({ ...added, refused: true });
    vi.mocked(turnOnAction).mockResolvedValue({ kind: 'done' });
    await open();
    choose('Google Drive', 'Edit');
    type('Client secret', 'word');
    click('Save');
    expect((await screen.findByRole('status')).textContent).toMatch(
      /^Google Drive is saved\. It is/,
    );
  });

  it('promises no new try when the refused app is replaced by another', async () => {
    answer({ ...added, refused: true });
    vi.mocked(turnOnAction).mockResolvedValue({ kind: 'done' });
    await open();
    choose('Google Drive', 'Edit');
    type('Client ID', 'another');
    type('Client secret', 'word');
    click('Save');
    expect((await screen.findByRole('status')).textContent).toBe('Google Drive is saved.');
  });

  it('warns while another client ID is typed that people have to connect again', async () => {
    answer(added);
    await open();
    choose('Google Drive', 'Edit');
    const warning = () => screen.queryByText(/everyone who is connected has to connect again/);
    expect(warning()).toBeNull();
    type('Client ID', 'another');
    expect(warning()).toBeTruthy();
    type('Client ID', ' client ');
    expect(warning()).toBeNull();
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

it('leaves the keyboard at the app when the page tells that a save without an answer was made', async () => {
  answer();
  vi.mocked(turnOnAction).mockRejectedValue(new Error('offline'));
  const { rerender } = await open();
  click('Connect Google Drive');
  type('Client ID', 'client');
  type('Client secret', 'word');
  click('Connect');
  await screen.findByRole('alert');
  click('Cancel');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  answer(added);
  rerender(await ConnectorsPage());
  const now = screen.getByRole('button', { name: 'Actions for Google Drive' });
  await waitFor(() => expect(document.activeElement).toBe(now));
});

describe('making an app of the company', () => {
  const opened = () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    click(/^Open /);
    const [address, , features] = open.mock.lastCall ?? [];
    expect(features).toContain('noopener');
    return new URL(String(address));
  };
  const connector = (provider: string, name: string) => answer({ provider, name });

  it('links the part of the guide about that app', async () => {
    connector('google_calendar', 'Google Calendar');
    await open();
    click('Connect Google Calendar');
    const link = screen.getByRole('link', { name: /^Steps for Google Calendar/ });
    expect(link.getAttribute('rel')).toContain('noopener');
    // GitHub makes the address of a heading out of its words.
    const guide = readFileSync('../../docs/connectors.md', 'utf8');
    const addresses = (guide.match(/^### .*$/gm) ?? []).map((heading) =>
      heading
        .slice(4)
        .toLowerCase()
        .replace(/[^\w -]/g, '')
        .replaceAll(' ', '-'),
    );
    expect(addresses).toContain(new URL(link.getAttribute('href') ?? '').hash.slice(1));
  });

  it('opens the filled in form at Linear, so there is no address to copy', async () => {
    connector('linear', 'Linear');
    await open();
    click('Connect Linear');
    const { origin, pathname, searchParams } = opened();
    expect(origin + pathname).toBe('https://linear.app/settings/api/applications/new');
    expect(searchParams.get('oauth.redirect_uris')).toBe(RETURN_URL);
    // Linear refuses a name with its own in it.
    expect(searchParams.get('oauth.client_name')).not.toMatch(/linear/i);
    expect(screen.queryByRole('button', { name: 'Copy address' })).toBeNull();
    expect(screen.getByText(/already filled in/)).toBeTruthy();
  });

  it('opens the filled in form at GitHub, which may only read', async () => {
    connector('github', 'GitHub');
    await open();
    click('Connect GitHub');
    const { origin, pathname, searchParams } = opened();
    expect(origin + pathname).toBe('https://github.com/settings/apps/new');
    expect(Object.fromEntries(searchParams)).toMatchObject({
      'callback_urls[]': RETURN_URL,
      webhook_active: 'false',
      issues: 'read',
      pull_requests: 'read',
    });
    expect([...searchParams.values()]).not.toContain('write');
    expect(searchParams.get('name')?.length).toBeLessThanOrEqual(34);
    expect(screen.queryByRole('button', { name: 'Copy address' })).toBeNull();
  });

  it('has one address to copy everywhere else, and never shows it', async () => {
    answer();
    await open();
    click('Connect Jira');
    expect(opened().hostname).toBe('developer.atlassian.com');
    expect(screen.getByRole('button', { name: 'Copy address' })).toBeTruthy();
    expect(screen.queryByText(RETURN_URL)).toBeNull();
    expect(screen.queryByDisplayValue(RETURN_URL)).toBeNull();
  });
});

describe('a source with a ready-made app', () => {
  const on = { ...added, clientId: null, readyMade: true, uses: 'ready_made' } as const;

  it('is connected with one press, and nothing is asked', async () => {
    answer({ readyMade: true });
    vi.mocked(turnOnReadyMadeAction).mockResolvedValue({ kind: 'done' });
    await open();
    click('Connect Google Drive');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      await screen.findByText(
        'Google Drive is added. Connect your own account to check that it works.',
      ),
    ).toBeTruthy();
    expect(turnOnReadyMadeAction).toHaveBeenCalledWith('google_drive', null);
    expect(document.activeElement).toBe(screen.getByRole('status'));
  });

  it('says why it was not connected', async () => {
    answer({ readyMade: true });
    vi.mocked(turnOnReadyMadeAction).mockResolvedValue({ kind: 'changed' });
    await open();
    click('Connect Google Drive');
    // In the card itself: on a phone, the end of the page is out of sight.
    expect(await card('Google Drive').findByText(/Someone else changed/)).toBeTruthy();
    expect(card('Jira').queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('is turned off after a question that says who is disconnected', async () => {
    answer(on);
    vi.mocked(turnOffAction).mockResolvedValue({ kind: 'done' });
    await open();
    click('Turn off Google Drive');
    const question = within(screen.getByRole('alertdialog'));
    expect(question.getByText(/3 people will be disconnected/)).toBeTruthy();
    expect(question.queryByText(/client ID/)).toBeNull();
    fireEvent.click(question.getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('Google Drive is turned off.')).toBeTruthy();
    expect(turnOffAction).toHaveBeenCalledWith('google_drive', on.savedAt);
  });

  it('can still use an app of the company, behind a quiet link', async () => {
    answer(on, { readyMade: true });
    await open();
    click('Use your own apps');
    click('Connect Jira');
    expect(screen.getByRole('dialog', { name: 'Connect Jira' })).toBeTruthy();
    click('Cancel');
    click('Use own app for Google Drive');
    expect(screen.getByText(/have to connect again/)).toBeTruthy();
    click('Cancel');
    click('Use the ready-made apps');
    expect(screen.getByRole('button', { name: 'Turn off Google Drive' })).toBeTruthy();
  });

  it('is not said to be open to learners once the server has lost the app', async () => {
    answer({ ...on, readyMade: false });
    await open();
    expect(card('Google Drive').getByText('Not working')).toBeTruthy();
    expect(card('Google Drive').queryByText('Open to learners')).toBeNull();
    click('Turn off Google Drive');
    expect(screen.getByText(/needs an app of your own/)).toBeTruthy();
    expect(screen.queryByText(/at any time/)).toBeNull();
  });

  it('has no such link on a server without ready-made apps', async () => {
    answer(added);
    await open();
    expect(screen.queryByRole('button', { name: 'Use your own apps' })).toBeNull();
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
