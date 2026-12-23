import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../test/render';
import { SettingsPage } from '../settings';
import type { ShellEntry } from '../shell-model';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);

const tab = (key: string, label: string, path: string): ShellEntry => ({
  key,
  label,
  path,
  icon: 'gear',
  summary: `${label} summary`,
});
const AUDIT = tab('audit', 'Audit log', '/admin/settings/audit-log');

const open = (entry: ShellEntry) => renderInTheme(<SettingsPage entry={entry} />);

afterEach(cleanup);

describe('a settings page', () => {
  it('says above its heading that it is a part of Settings, and which', () => {
    open(AUDIT);
    expect(screen.getByText('Settings · Audit log')).toBeTruthy();
  });

  it('has no tabs of its own: the menu leads to the other settings pages', () => {
    open(AUDIT);
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('is headed by its own name and says plainly that it is not built', () => {
    open(AUDIT);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Audit log');
    expect(screen.getByText('This page is not built yet')).toBeTruthy();
  });
});
