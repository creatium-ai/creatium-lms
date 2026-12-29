import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { aMapping, aToken } from '../../../../../../../test/sign-in';
import { ShellMenuProvider } from '../../../../../_ui/shell-menu';
import type { ShellEntry } from '../../../../../_ui/shell-model';
import type { SignInView } from '../../_state/load';
import { SignInScreen } from '../SignInScreen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({}));

const page = (key: string, label: string, path: string, tab?: ShellEntry['tab']): ShellEntry => ({
  key,
  tab,
  label,
  path,
  icon: 'gear',
  summary: `${label} summary`,
});
const PAGES = [
  page('sign-in', 'Sign-in', '/admin/settings/sign-in', 'sign-in'),
  page('audit', 'Audit log', '/admin/settings/audit-log', 'company'),
];
const MAPPINGS: SignInView['mappings'] = {
  roles: ['admin'],
  rows: { kind: 'list', items: [{ ...aMapping(), savedRole: 'admin', unitName: null }] },
};
const WAYS: SignInView['ways'] = { kind: 'known', password: true, providers: [] };
const SYNC: SignInView['sync'] = {
  address: 'https://lms.example.org/scim/v2',
  tokens: { kind: 'list', items: [aToken()] },
};

function open(parts: Omit<SignInView, 'ways'>) {
  const view = { ways: WAYS, ...parts };
  const settings = { ...page('settings', 'Settings', '/admin/settings'), pages: PAGES };
  return renderInTheme(
    <ShellMenuProvider groups={[{ key: 'administration', label: 'Admin', entries: [settings] }]}>
      <SignInScreen view={view} />
    </ShellMenuProvider>,
  );
}
const ADD = 'Add Google, Microsoft or Okta';
const cardNames = () =>
  screen.getAllByRole('region').map((region) => {
    const heading = document.getElementById(region.getAttribute('aria-labelledby') ?? '');
    return heading?.textContent;
  });

afterEach(cleanup);

describe('the sign-in settings screen', () => {
  it('is a tab of Settings, and marks itself', () => {
    open({ mappings: MAPPINGS, sync: SYNC });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Settings');
    const selected = screen.getAllByRole('tab', { selected: true });
    expect(selected.map((item) => item.textContent)).toEqual(['Sign-in']);
  });

  it('draws a closed row for the ways to sign in and each thing to set up', () => {
    open({ mappings: MAPPINGS, sync: SYNC });
    expect(cardNames()).toEqual(['Ways to sign in', 'Roles from groups', 'Account sync', ADD]);
    for (const row of screen.getAllByRole('button', { expanded: false })) {
      expect(document.getElementById(row.getAttribute('aria-controls') ?? '')?.hidden).toBe(true);
    }
    expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(4);
  });

  it('shows the work email setting when the API returns it', () => {
    const join = {
      enabled: false,
      available: true,
      proof: 'lms-join=example',
      version: 0,
      domains: [],
    };
    open({ join, mappings: MAPPINGS, sync: SYNC });
    expect(cardNames()).toContain('Join with a work email');
    expect(
      screen
        .getByRole('button', { name: 'Join with a work email Off' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('leaves out the groups for a person who may not manage roles', () => {
    open({ mappings: null, sync: SYNC });
    expect(cardNames()).toEqual(['Ways to sign in', 'Account sync', ADD]);
  });

  it('leaves out account sync for a person who may not manage the platform', () => {
    open({ mappings: MAPPINGS, sync: null });
    expect(cardNames()).toEqual(['Ways to sign in', 'Roles from groups', ADD]);
  });
});
