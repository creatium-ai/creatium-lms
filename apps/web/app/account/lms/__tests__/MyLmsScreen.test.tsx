import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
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

it('names each LMS with its address and role, and opens it with a plain link', () => {
  render(<MyLmsScreen look={null} brand={BRAND} back="/admin" items={ITEMS} canCreate />);
  const [pine, cedar] = screen.getAllByRole('listitem');
  expect(pine).toHaveTextContent('Pine School');
  expect(pine).toHaveTextContent('learn.example.org/pine');
  expect(pine).toHaveTextContent('Open now');
  expect(within(cedar).getByRole('link')).toHaveAttribute('href', '/account/lms/open?id=b');
  expect(cedar).toHaveTextContent('Learner');
  expect(screen.getByRole('link', { name: 'New LMS' })).toHaveAttribute('href', '/account/lms/new');
});

it('offers no new one to someone who may not make it', () => {
  render(<MyLmsScreen look={null} brand={BRAND} back="/learner" items={ITEMS} canCreate={false} />);
  expect(screen.queryByRole('link', { name: 'New LMS' })).toBeNull();
});
