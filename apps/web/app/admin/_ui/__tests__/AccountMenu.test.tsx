import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../../_lms/paths';
import { LeaveUnsaved } from '../../(shell)/courses/_leave/LeaveQuestion';
import { AdminSearch } from '../../_search/AdminSearch';
import { AccountMenu } from '../AccountMenu';
import type { ShellPerson } from '../shell-model';

vi.mock('../../_search/actions', () => ({ searchAction: vi.fn() }));
vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const PERSON: ShellPerson = {
  name: 'Asha Rao',
  email: 'asha.rao@example.org',
  roles: ['Creator'],
  manyLms: true,
};
const ITEMS = [
  ['Your account', '/admin/settings/account'],
  ['My learning', '/learner'],
  [MY_LMS_TITLE, MY_LMS_PATH],
  ['Connect ChatGPT', '/admin/settings/mcp'],
] as const;

const button = () => screen.getByRole('button', { name: /Asha Rao/ });
const question = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' });
const answer = (name: string) => within(question()!).getByRole('button', { name });

async function show(isUnsaved: boolean): Promise<void> {
  const connect = Promise.resolve({ label: 'Connect ChatGPT', path: '/admin/settings/mcp' });
  renderInTheme(
    <>
      <AccountMenu person={PERSON} signOutPath={null} connect={connect} />
      {isUnsaved ? <LeaveUnsaved isSaving={false} /> : null}
    </>,
  );
  await userEvent.click(button());
}

beforeEach(() => resetNavigation('/admin/brand'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each(ITEMS)('asks before %s takes unsaved work, and then goes there', async (name, path) => {
  await show(true);
  await userEvent.click(await screen.findByRole('menuitem', { name }));
  expect(question()).toBeTruthy();
  expect(navigation.push).not.toHaveBeenCalled();
  await userEvent.click(answer('Leave'));
  expect(navigation.push.mock.calls).toEqual([[path]]);
});

it('closes for the question, and is where the focus is for who stays', async () => {
  await show(true);
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByRole('menu')).toBeNull();
  await userEvent.click(answer('Stay here'));
  await waitFor(() => expect(question()).toBeNull());
  expect(document.activeElement).toBe(button());
  expect(navigation.push).not.toHaveBeenCalled();
});

it('has the search while a low window has no room for it under the logo', async () => {
  const matchMedia = (query: string) =>
    Object.assign(new EventTarget(), { media: query, matches: query.includes('max-height: 669') });
  vi.stubGlobal('matchMedia', matchMedia);
  renderInTheme(
    <AdminSearch menu={[]}>
      <AccountMenu person={PERSON} signOutPath={null} />
    </AdminSearch>,
  );
  await userEvent.click(button());
  await userEvent.click(screen.getByRole('menuitem', { name: 'Search Ctrl K' }));
  expect(screen.queryByRole('menu')).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Search' })).toBeTruthy();
});

it('asks nothing while everything is saved', async () => {
  await show(false);
  const links = await screen.findAllByRole('menuitem');
  expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual(ITEMS);
  const stopHere = vi.fn((event: Event) => event.preventDefault());
  document.addEventListener('click', stopHere, { once: true });
  await userEvent.click(links[0]!);
  expect(stopHere).toHaveBeenCalledOnce();
  expect(question()).toBeNull();
  expect(screen.queryByRole('menu')).toBeNull();
});
