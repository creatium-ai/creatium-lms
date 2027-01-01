import type { Setup } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../../../test/me';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { loadMe } from '../../../../../_api/me';
import { fetchRequestSettings } from '../../../../../_api/course-requests';
import { fetchSetup } from '../../../../../_api/setup';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import { saveSetup } from '../../../../setup/actions';
import DesktopPage from '../desktop/page';
import GeneralPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/setup', () => ({ fetchSetup: vi.fn() }));
vi.mock('../../../../../_api/course-requests', () => ({ fetchRequestSettings: vi.fn() }));
vi.mock('../_requests/actions', () => ({
  changeRequestsAction: vi.fn(),
  readRequestsAction: vi.fn(),
}));
vi.mock('../../../../setup/actions', () => ({ saveSetup: vi.fn() }));

const { organisationId } = personWith();
const setup: Setup = {
  name: 'North School',
  choices: null,
  completedAt: '2026-12-22T10:00:00Z',
  version: 3,
  slug: null,
};
const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: /Company name/ });
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });
const type = (value: string) => fireEvent.change(field(), { target: { value } });

beforeEach(() => {
  resetNavigation('/admin/settings/general');
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('it_admin'));
  vi.mocked(fetchSetup).mockResolvedValue({ ok: true, data: setup });
  vi.mocked(fetchRequestSettings).mockResolvedValue({ ok: true, data: { managersAnswer: false } });
});
afterEach(cleanup);

it('saves a new name without finishing setup, and then uses the new version', async () => {
  vi.mocked(saveSetup).mockResolvedValue({
    kind: 'saved',
    setup: { ...setup, name: 'West School', version: 4 },
  });
  renderInTheme(await GeneralPage());
  expect(field().value).toBe('North School');
  expect(save().disabled).toBe(true);
  type(' West School ');
  fireEvent.click(save());
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(field().value).toBe('West School');
  type('East School');
  fireEvent.click(save());
  await waitFor(() => expect(saveSetup).toHaveBeenCalledTimes(2));
  expect(vi.mocked(saveSetup).mock.calls).toEqual([
    [
      organisationId,
      { name: ' West School ', previousName: 'North School', version: 3, finish: false },
    ],
    [
      organisationId,
      { name: 'East School', previousName: 'West School', version: 4, finish: false },
    ],
  ]);
});

it.each([
  ['conflict', /Someone else changed this/],
  ['refused', /may not change this/],
  ['failed', /could not be saved/],
] as const)('says why it was not saved, and keeps what was typed (%s)', async (kind, words) => {
  vi.mocked(saveSetup).mockResolvedValue({ kind });
  renderInTheme(await GeneralPage());
  type('West School');
  fireEvent.click(save());
  expect((await screen.findByText(words)).closest('[role="alert"]')).toBeTruthy();
  expect(field().value).toBe('West School');
});

it.each([
  ['the browser', () => Promise.reject(new Error('private'))],
  ['the server', () => Promise.resolve({ kind: 'unreachable' } as const)],
])(
  'says that it may be saved when %s got no answer, and keeps what was typed',
  async (_who, answer) => {
    vi.mocked(saveSetup).mockImplementation(answer);
    renderInTheme(await GeneralPage());
    type('West School');
    fireEvent.click(save());
    expect((await screen.findByText(UNSURE_MESSAGE)).closest('[role="alert"]')).toBeTruthy();
    expect(field().value).toBe('West School');
    expect(save().disabled).toBe(false);
  },
);

it('shows who answers course requests, also when that could not be read', async () => {
  renderInTheme(await GeneralPage());
  expect(screen.getByRole('switch', { name: /Direct managers/ })).toBeTruthy();
  cleanup();
  vi.mocked(fetchRequestSettings).mockResolvedValue({ ok: false, kind: 'not_found' });
  renderInTheme(await GeneralPage());
  expect(screen.queryByRole('switch')).toBeNull();
  expect(field().value).toBe('North School');
});

it('does not send an empty name', async () => {
  renderInTheme(await GeneralPage());
  type('  ');
  fireEvent.click(save());
  expect(screen.getByText(/Enter a name on one line/)).toBeTruthy();
  expect(saveSetup).not.toHaveBeenCalled();
});

it('asks nothing for a person who may not set up the platform', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('manager'));
  renderInTheme(await GeneralPage());
  expect(screen.getByText('Company name is not part of your account')).toBeTruthy();
  expect(fetchSetup).not.toHaveBeenCalled();
});

it('names the desktop app when access to its settings is denied', async () => {
  vi.mocked(loadMe).mockResolvedValue(signedInAs('manager'));
  renderInTheme(await DesktopPage());
  expect(screen.getByText('Desktop app is not part of your account')).toBeTruthy();
});

it('offers a retry when the saved name could not be read', async () => {
  vi.mocked(fetchSetup).mockResolvedValue({ ok: false, kind: 'unreadable', requestId: 'req-7' });
  renderInTheme(await GeneralPage());
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getByText('req-7')).toBeTruthy();
});
