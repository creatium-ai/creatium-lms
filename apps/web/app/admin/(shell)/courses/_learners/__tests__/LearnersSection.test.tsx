import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersSection } from '../LearnersSection';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({}));

const show = (after: string | null, look?: { plain: boolean }) =>
  renderInTheme(
    <LearnersSection
      course={{ id: 'c1', title: 'Price talk' }}
      view={{ kind: 'learners', rows: [], after, next: null }}
      base="/admin/courses/c1?tab=people"
      abilities={{ enrol: false, remove: false } as never}
      {...look}
    />,
  );

afterEach(cleanup);

describe('the people of a course', () => {
  it('says nobody is enrolled only on the first page', () => {
    show(null);
    expect(screen.getByText('Nobody is enrolled yet')).toBeTruthy();
  });

  it('stands on the page itself in a course, with a short line on who is in it', () => {
    show(null, { plain: true });
    const region = screen.getByRole('region', { name: 'Learners' });
    expect(region.className).not.toContain('MuiCard');
    expect(screen.getByText('Everyone enrolled, now or before.')).toBeTruthy();
    cleanup();
    show(null);
    expect(screen.getByRole('region', { name: 'Learners' }).className).toContain('MuiCard');
    expect(screen.getByText(/first enrolled first/)).toBeTruthy();
  });

  it('says a later page is empty, and leads to the first page', () => {
    show('c2');
    expect(screen.getByText('This page is empty')).toBeTruthy();
    expect(screen.queryByText('Nobody is enrolled yet')).toBeNull();
    const back = screen.getByRole('link', { name: 'Go to the first page' });
    expect(back.getAttribute('href')).toBe('/admin/courses/c1?tab=people');
  });
});
