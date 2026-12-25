import type { Role } from '@open-lms/contracts';
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { personWith, signedInAs } from '../../../../../test/me';
import { resetRequest } from '../../../../../test/next-headers';
import { navigation, resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { loadMe, type MeResult } from '../../../../_api/me';
import { mayOpenEmail } from '../../../_guard/mail';
import { shellData } from '../../../_guard/shell-data';
import { ADMIN_TITLE } from '../../../_ui/brand';
import { ShellMenuProvider } from '../../../_ui/shell-menu';
import { rowStatesOf } from '../_rows/states';
import SettingsPage, { generateMetadata } from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../../test/next-headers')).headersMock);
vi.mock('../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_guard/mail', () => ({ mayOpenEmail: vi.fn() }));
vi.mock('../_rows/states', () => ({ rowStatesOf: vi.fn(() => ({})) }));

const answer = (result: MeResult) => vi.mocked(loadMe).mockResolvedValue(result);
const visit = (query: Record<string, string> = {}) =>
  SettingsPage({ searchParams: Promise.resolve(query) });
const headings = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent);

async function openAs(role: Role, query?: Record<string, string>, mailAvailable = false) {
  answer(signedInAs(role));
  vi.mocked(mayOpenEmail).mockResolvedValue(mailAvailable);
  const page = await visit(query);
  const { groups } = shellData(personWith(role), {
    initialLayout: 'rail',
    signOutPath: null,
    mailAvailable,
  });
  await act(async () => {
    renderInTheme(<ShellMenuProvider groups={groups}>{page}</ShellMenuProvider>);
  });
}
const links = () =>
  screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);

beforeEach(() => {
  resetNavigation();
  resetRequest();
  vi.mocked(loadMe).mockReset();
});
afterEach(cleanup);

describe('the Settings address', () => {
  it.each<[string, string[][]]>([
    [
      'company',
      [
        ['Name', '/admin/settings/general'],
        ['Audit log', '/admin/settings/audit-log'],
      ],
    ],
    [
      'ai',
      [
        ['AI provider', '/admin/settings/ai'],
        ['AI coach', '/admin/settings/ai-coach'],
        ['Creatium', '/admin/settings/creatium'],
      ],
    ],
    [
      'connections',
      [
        ['Connectors', '/admin/settings/connectors'],
        ['MCP', '/admin/settings/mcp'],
        ['Outside tools', '/admin/settings/outside-tools'],
      ],
    ],
  ])('lists the pages of its %s tab, and reads only those', async (tab, rows) => {
    await openAs('admin', { tab });
    expect(headings()).toEqual(['Settings']);
    expect(links()).toEqual(rows);
    const keys = vi.mocked(rowStatesOf).mock.lastCall?.[0];
    expect(keys).toHaveLength(rows.length);
  });

  it('lists Email under Company, and reads it, where this install allows it', async () => {
    await openAs('admin', {}, true);
    expect(links()).toContainEqual(['Email', '/admin/settings/email']);
    expect(rowStatesOf).toHaveBeenLastCalledWith(['general', 'email', 'audit']);
  });

  it.each([{}, { tab: 'no-such-tab' }])('opens on Company for %j', async (query) => {
    await openAs('it_admin', query as Record<string, string>);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Company');
  });

  it('sends the Sign-in tab to the page that is that tab', async () => {
    answer(signedInAs('admin'));
    await expect(visit({ tab: 'sign-in' })).rejects.toThrow(/^NEXT_REDIRECT/);
    expect(navigation.redirect).toHaveBeenCalledWith('/admin/settings/sign-in');
  });

  it.each<[string, Role, string]>([
    ['an auditor', 'auditor', '/admin/settings/audit-log'],
    ['a manager', 'manager', '/admin/settings/account'],
    ['a creator', 'author', '/admin/settings/account'],
  ])('takes %s to the one page that is theirs', async (_who, role, path) => {
    answer(signedInAs(role));
    await expect(visit()).rejects.toThrow(/^NEXT_REDIRECT/);
    expect(navigation.redirect).toHaveBeenCalledWith(path);
  });

  it('shows a learner the no-access state, and leads nowhere', async () => {
    answer(signedInAs());
    renderInTheme(await visit());
    expect(headings()).toEqual(['You do not have admin access']);
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(await generateMetadata()).toEqual({
      title: `You do not have admin access · ${ADMIN_TITLE}`,
    });
  });

  it('draws nothing of Settings for a signed-out person', async () => {
    answer({ kind: 'signed_out' });
    renderInTheme(await visit());
    expect(screen.queryByText(/Settings/)).toBeNull();
    expect(navigation.redirect).not.toHaveBeenCalled();
  });
});
