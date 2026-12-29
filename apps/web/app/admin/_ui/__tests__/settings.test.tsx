import type { ReactNode } from 'react';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import type { SettingsTabKey } from '../../_menu/settings-tabs';
import { SettingsPageTop, SettingsRows, SettingsTop, type RowStates } from '../settings';
import { ShellMenuProvider } from '../shell-menu';
import type { ShellEntry } from '../shell-model';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const page = (key: string, label: string, tab: SettingsTabKey, rowLabel?: string): ShellEntry => ({
  key,
  label,
  path: `/admin/settings/${key}`,
  icon: 'gear',
  summary: `${label} summary`,
  tab,
  rowLabel,
});
const NAME = page('general', 'Company name', 'company', 'Name');
const AUDIT = page('audit-log', 'Audit log', 'company');
const SIGN_IN = page('sign-in', 'Sign-in', 'sign-in');
const AI = page('ai', 'AI provider', 'ai');
const TOOLS = page('mcp', 'Claude and ChatGPT', 'connections');
const ALL = [NAME, AUDIT, SIGN_IN, AI, TOOLS];

const open = async (screenOf: ReactNode, pages: readonly ShellEntry[] = ALL) => {
  const settings = { ...page('settings', 'Settings', 'company'), pages };
  const groups = [{ key: 'administration' as const, label: 'Admin', entries: [settings] }];
  await act(async () => {
    renderInTheme(<ShellMenuProvider groups={groups}>{screenOf}</ShellMenuProvider>);
  });
};
const tabs = () => within(screen.getByRole('tablist', { name: 'Settings' })).getAllByRole('tab');

afterEach(cleanup);

describe('the top of Settings', () => {
  it('offers four tabs, each a real link, and marks the open one', async () => {
    await open(<SettingsTop current="ai" />);
    expect(tabs().map((tab) => [tab.tagName, tab.textContent, tab.getAttribute('href')])).toEqual([
      ['A', 'Company', '/admin/settings'],
      ['A', 'Sign-in', '/admin/settings/sign-in'],
      ['A', 'AI', '/admin/settings?tab=ai'],
      ['A', 'Connections', '/admin/settings?tab=connections'],
    ]);
    const selected = screen.getAllByRole('tab', { selected: true });
    expect(selected.map((tab) => tab.textContent)).toEqual(['AI']);
  });

  it('leaves out a tab with nothing in it for this person', async () => {
    await open(<SettingsTop current="company" />, [NAME, AI]);
    expect(tabs().map((tab) => tab.textContent)).toEqual(['Company', 'AI']);
  });
});

describe('the rows of a tab', () => {
  const show = (states: RowStates) => open(<SettingsRows tab="company" states={states} />);
  const rows = () =>
    screen.getAllByRole('link').map((row) => [row.textContent, row.getAttribute('href')]);

  it('names each page, says how it stands and opens it', async () => {
    await show({ general: Promise.resolve('North School') });
    expect(rows()).toEqual([
      ['NameNorth School', '/admin/settings/general'],
      ['Audit log', '/admin/settings/audit-log'],
    ]);
  });

  it('opens a page whose state is still being read, or could not be', async () => {
    await show({ general: new Promise(() => undefined), 'audit-log': Promise.resolve(null) });
    expect(rows().map(([text]) => text)).toEqual(['Name', 'Audit log']);
  });
});

describe('the top of an opened page', () => {
  it('leads back to the tab that lists it', async () => {
    await open(<SettingsPageTop entry={AI} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('AI provider');
    const back = screen.getByRole('link', { name: 'AI' });
    expect(back.getAttribute('href')).toBe('/admin/settings?tab=ai');
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('marks what the page promises as a fact, so a phone shows it too', async () => {
    await open(<SettingsPageTop entry={AUDIT} fact="Records stay." />);
    expect(screen.getByText('Records stay.').hasAttribute('data-fact')).toBe(true);
  });

  it('has no way back for a person whose Settings are only that page', async () => {
    await open(<SettingsPageTop entry={AUDIT} />, [AUDIT]);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
