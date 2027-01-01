import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { abilitiesOf } from '../../_course/abilities';
import { LearnersSection } from '../LearnersSection';
import type { LearnersView, Listed } from '../load';
import { toRow } from '../model';

const base = '/admin/analytics/c1';
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => base }));
vi.mock('../../_actions/actions', () => ({
  findAudiencesAction: async () => ({
    kind: 'found',
    groups: { items: [], next: null },
    units: { items: [], next: null },
  }),
}));

const page = (after: string | null): Listed => ({
  kind: 'learners',
  status: 'all',
  rows: [toRow(aLearner())],
  after,
  next: after ? null : 'more',
});

const report = (view: Exclude<LearnersView, { kind: 'missing' }>) => (
  <>
    <a href="/admin/analytics">Analytics</a>
    <LearnersSection
      course={{ id: 'c1', title: 'Fire safety' }}
      view={view}
      base={base}
      abilities={abilitiesOf(['people.read', 'progress.read'])}
    />
  </>
);

const list = () => screen.getByRole('group', { name: 'Learners of this course' });
const next = () => screen.getByRole('button', { name: 'Next' });

async function turnPage() {
  const { rerender } = renderInTheme(report(page(null)));
  next().focus();
  await userEvent.keyboard('{Enter}');
  expect(push).toHaveBeenCalledWith(base + '?after=more', { scroll: false });
  return rerender;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('moves focus from the pager to the next rows', async () => {
  const rerender = await turnPage();
  rerender(report(page('more')));
  expect(document.activeElement).toBe(list());
});

it('keeps typing in the team search when the new rows arrive', async () => {
  const rerender = await turnPage();
  await userEvent.click(screen.getByRole('button', { name: /^Team or group:/ }));
  const field = screen.getByRole('combobox', { name: 'Search teams and groups' });
  await userEvent.type(field, 'No');
  rerender(report(page('more')));
  expect(document.activeElement).toBe(field);
  await userEvent.keyboard('rth');
  expect(field).toHaveProperty('value', 'North');
});

it.each(['success', 'failure'])('keeps focus outside the report on delayed %s', async (result) => {
  const rerender = await turnPage();
  const link = screen.getByRole('link', { name: 'Analytics' });
  link.focus();
  const failed = { kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } } as const;
  rerender(report(result === 'success' ? page('more') : failed));
  expect(document.activeElement).toBe(link);
});

it('moves focus to the list when Show all learners goes away', async () => {
  const { rerender } = renderInTheme(
    report({ kind: 'learners', status: 'late', rows: [], next: null, after: null }),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Show all learners' }));
  rerender(report(page(null)));
  expect(document.activeElement).toBe(list());
});
