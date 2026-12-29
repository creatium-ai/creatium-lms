import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { LmsRow } from '../../../_lms/row';
import { MyLmsScreen } from '../MyLmsScreen';

const BRAND = { name: 'Open LMS', picture: null };
const ITEMS: LmsRow[] = [
  {
    id: 'a',
    name: 'Pine School',
    address: 'learn.example.org/pine',
    logo: null,
    role: 'Admin',
    runs: true,
    open: true,
  },
  {
    id: 'b',
    name: 'Cedar Health',
    address: null,
    logo: '/learner-api/companies/cedar/logo?v=1',
    role: 'Learner',
    runs: false,
    open: false,
  },
];

afterEach(cleanup);

it('names each LMS with its address and role, and opens it with a plain link', () => {
  render(<MyLmsScreen look={null} brand={BRAND} back="/admin" items={ITEMS} canCreate />);
  const [pine, cedar] = screen.getAllByRole('listitem');
  expect(pine?.textContent).toContain('Pine School');
  expect(pine?.textContent).toContain('learn.example.org/pine');
  expect(pine?.textContent).toContain('Open now');
  expect(cedar?.querySelector('a')?.getAttribute('href')).toBe('/account/lms/open?id=b');
  expect(cedar?.textContent).toContain('Learner');
  expect(screen.getByRole('link', { name: 'New LMS' }).getAttribute('href')).toBe(
    '/account/lms/new',
  );
});

it('offers no new one to someone who may not make it', () => {
  render(<MyLmsScreen look={null} brand={BRAND} back="/learner" items={ITEMS} canCreate={false} />);
  expect(screen.queryByRole('link', { name: 'New LMS' })).toBeNull();
});

it('keeps the address on a phone for two with the same name', () => {
  const twins = [
    { ...ITEMS[0]!, id: 'c', address: 'learn.example.org/birch' },
    { ...ITEMS[0]!, id: 'd', address: 'learn.example.org/birch-2', name: 'pine school ' },
    { ...ITEMS[1]!, address: 'learn.example.org/cedar' },
  ];
  render(<MyLmsScreen look={null} brand={BRAND} back="/admin" items={twins} canCreate />);
  const shown = screen
    .getAllByRole('listitem')
    .map((row) => row.querySelector<HTMLElement>('[data-address]')?.dataset.address);
  expect(shown).toEqual(['always', 'always', 'wide']);
});
