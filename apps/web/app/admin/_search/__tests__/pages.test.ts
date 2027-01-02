import { describe, expect, it } from 'vitest';
import type { ShellEntry, ShellGroup } from '../../_ui/shell-model';
import { findPages } from '../pages';

const entry = (label: string, summary: string, pages?: ShellEntry[]): ShellEntry => ({
  ...{ key: label, label, summary, icon: 'home', path: `/admin/${label}` },
  ...(pages ? { pages } : {}),
});
const MENU: ShellGroup[] = [
  {
    key: 'administration',
    label: 'Administration',
    entries: [
      entry('People', 'Everyone who can sign in.'),
      entry('Settings', 'How the LMS works.', [
        entry('Sign-in', 'How people get in.'),
        entry('Audit log', 'What was changed, and by whom.'),
      ]),
    ],
  },
];
const titles = (text: string) => findPages(MENU, text).hits.map(({ title }) => title);

describe('the pages a search finds', () => {
  it('are found by the start of every word, named ones first', () => {
    expect(titles('sign')).toEqual(['Sign-in', 'People']);
    expect(titles('log aud')).toEqual(['Audit log']);
    expect(titles('udit')).toEqual([]);
  });

  it('say which page of the menu they are in', () => {
    expect(findPages(MENU, 'audit').hits).toEqual([
      { id: 'Audit log', title: 'Audit log', note: 'Settings', href: '/admin/Audit log' },
    ]);
  });

  it('have the pages behind the picture of the person', () => {
    expect(findPages([], 'account').hits[0]?.href).toBe('/admin/settings/account');
  });

  it('are none for signs only, and none the menu does not have', () => {
    expect(titles('--')).toEqual([]);
    expect(titles('roles')).toEqual([]);
  });
});
