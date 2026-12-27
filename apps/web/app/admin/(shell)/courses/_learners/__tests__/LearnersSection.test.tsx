import type { LearnerStatus } from '@open-lms/contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({}));

interface Page {
  everyone?: boolean;
  after?: string | null;
  next?: string | null;
  rows?: ReturnType<typeof toRow>[];
  can?: boolean;
  status?: LearnerStatus;
}

const show = ({
  after = null,
  next = null,
  rows = [],
  can = false,
  status = 'all',
  everyone,
}: Page = {}) =>
  renderInTheme(
    <LearnersSection
      course={{ id: 'c1', title: 'Price talk' }}
      view={{ kind: 'learners', status, rows, after, next }}
      base="/admin/courses/c1?tab=people"
      abilities={{ enrol: can, remove: can } as never}
      everyone={everyone}
    />,
  );

afterEach(cleanup);

describe('the people of a course', () => {
  it('says nobody is enrolled only on the first page', () => {
    show();
    expect(screen.getByText('Nobody is enrolled yet')).toBeTruthy();
  });

  it('says a later page is empty, and leads to the first page', () => {
    show({ after: 'c2' });
    expect(screen.getByText('This page is empty')).toBeTruthy();
    expect(screen.queryByText('Nobody is enrolled yet')).toBeNull();
    const back = screen.getByRole('link', { name: 'Go to the first page' });
    expect(back.getAttribute('href')).toBe('/admin/courses/c1?tab=people');
  });

  it('says who the list is of, where there is one', () => {
    show({ rows: [toRow(aLearner())] });
    expect(screen.getByText('Everyone enrolled, now or before.')).toBeTruthy();
    cleanup();
    show({ can: true });
    expect(screen.queryByText('Everyone enrolled, now or before.')).toBeNull();
  });

  it.each(['finished', 'late', 'not_finished'] as const)(
    'does not say the list has everyone while it is filtered: %s',
    (status) => {
      show({ rows: [toRow(aLearner())], status });
      expect(screen.queryByText('Everyone enrolled, now or before.')).toBeNull();
    },
  );

  it('tells a manager of teams that only their people are listed', () => {
    show({ rows: [toRow(aLearner())], everyone: false });
    expect(screen.getByText('People of your teams who are enrolled, now or before.')).toBeTruthy();
    expect(screen.queryByText('Everyone enrolled, now or before.')).toBeNull();
  });

  it('counts and pages only when there is more than one page', () => {
    const rows = [toRow(aLearner())];
    show({ rows });
    expect(screen.queryByText(/on this page/)).toBeNull();
    cleanup();
    show({ rows, next: 'c2' });
    expect(screen.getByText('1 learner on this page')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
  });

  it('opens a person, and asks before taking them out', () => {
    show({ rows: [toRow(aLearner())], can: true });
    fireEvent.click(screen.getByRole('button', { name: 'Grace Mbeki' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from course' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain('Remove Grace Mbeki from Price talk?');
  });

  it('offers nothing to change to someone who only reads', () => {
    show({ rows: [toRow(aLearner())] });
    expect(screen.queryByRole('button', { name: 'Enroll people' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Grace Mbeki' }));
    expect(screen.getByRole('dialog', { name: 'Grace Mbeki' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Remove|Change/ })).toBeNull();
  });
});
