import type { MyLms } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { MyLms as PaperLms } from '../../(learner)/_themes/paper/parts';
import { MyLms as RoomLms } from '../../(learner)/_themes/studio/parts';
import { AccountLms } from '../LmsList';
import { loadLmsRows, rowsOf } from '../rows';

const readMyLms = vi.hoisted(() => vi.fn());
vi.mock('../../_api/my-lms', () => ({ readMyLms }));
vi.mock('../../_api/company', () => ({ companyAddresses: () => true }));
vi.mock('../../_auth/settings', () => ({
  signInSettings: () => ({ webUrl: 'https://learn.example.org' }),
}));

const lms = (id: string, name: string, given: Partial<MyLms> = {}): MyLms => ({
  id,
  name,
  slug: id,
  logo: null,
  roles: [],
  unitRoles: [],
  open: false,
  ...given,
});
const MINE = [
  lms('pine', 'Pine School', { roles: ['it_admin'], open: true, logo: 'v1' }),
  lms('cedar', 'Cedar Health', { roles: ['admin', 'author'] }),
  lms('birch', 'Birch Foods', { unitRoles: ['manager'] }),
  lms('elm', 'Elm Studio'),
];

beforeEach(() => readMyLms.mockReset());

afterEach(cleanup);

it('says the role held in each one, and counts only those run as a whole', () => {
  const rows = rowsOf(MINE);
  expect(rows.map(({ role }) => role)).toEqual(['Admin', 'Admin, Creator', 'Manager', 'Learner']);
  expect(rows.map(({ runs }) => runs)).toEqual([true, true, false, false]);
  expect(rows[0]).toMatchObject({
    address: 'learn.example.org/pine',
    logo: '/learner-api/companies/pine/logo?v=v1',
  });
});

it.each([
  ['admin', AccountLms],
  ['Paper', PaperLms],
  ['Room', RoomLms],
])('lists them in the %s settings, each a way in and none a way to change a role', (_app, List) => {
  renderInTheme(<List items={rowsOf(MINE)} />);
  const part = within(screen.getByRole('region', { name: 'My LMSs' }));
  expect(part.getByText('Admin of 2')).toBeTruthy();
  const links = part.getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual(
    MINE.map(({ id }) => `/account/lms/open?id=${id}`),
  );
  expect(links[0]?.textContent).toContain('Open now');
  expect(links[1]?.textContent).not.toContain('Open now');
  for (const control of ['button', 'combobox', 'textbox', 'switch']) {
    expect(part.queryByRole(control)).toBeNull();
  }
});

it.each([
  ['admin', AccountLms],
  ['Paper', PaperLms],
  ['Room', RoomLms],
])('tells two with the same name apart by their address in the %s settings', (_app, List) => {
  const items = rowsOf([lms('elm', 'Elm Studio'), lms('elm-2', 'Elm Studio'), lms('oak', 'Oak')]);
  renderInTheme(<List items={items} />);
  const rows = screen.getAllByRole('link').map((row) => row.textContent);
  expect(rows[0]).toContain('learn.example.org/elm');
  expect(rows[1]).toContain('learn.example.org/elm-2');
  expect(rows[2]).not.toContain('learn.example.org');
});

it('shows the first letter in place of a logo that does not load', () => {
  const { container } = renderInTheme(<AccountLms items={rowsOf(MINE)} />);
  const logo = container.querySelector('img') as HTMLImageElement;
  expect(logo.getAttribute('src')).toBe('/learner-api/companies/pine/logo?v=v1');
  fireEvent.error(logo);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('i')?.textContent).toBe('P');
});

it('is there only for an account with two or more, and never breaks the settings', async () => {
  expect(await loadLmsRows(undefined)).toBeUndefined();
  expect(readMyLms).not.toHaveBeenCalled();
  readMyLms.mockResolvedValue({ ok: true, data: { items: MINE.slice(0, 1) } });
  expect(await loadLmsRows(true)).toBeUndefined();
  readMyLms.mockResolvedValue({ ok: false, failure: { code: 'unreachable' } });
  expect(await loadLmsRows(true)).toBeUndefined();
  readMyLms.mockResolvedValue({ ok: true, data: { items: MINE } });
  expect(await loadLmsRows(true)).toHaveLength(4);
});
