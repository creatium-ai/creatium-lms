import type { LearnerProgress } from '@open-lms/contracts';
import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T10:00:00.000Z') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('shows the reader’s dates on the table and phone after hydrating the UTC page', () => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  const learner = aLearner({
    enrolledAt: '2026-12-22T20:00:00.000Z',
    completedAt: '2026-12-24T20:00:00.000Z',
    attempt: null,
    dueAt: '2026-12-26T23:59:59.000Z',
  });
  const page = (
    <MakerProvider>
      <LearnersList rows={[toRow(learner)]} busy={false} />
    </MakerProvider>
  );
  const container = document.createElement('div');
  container.innerHTML = renderToString(page);
  expect(container.textContent).toContain('Completed 24 Dec');
  const onRecoverableError = vi.fn();
  render(page, { container, hydrate: true, onRecoverableError });
  expect(onRecoverableError).not.toHaveBeenCalled();
  const table = within(container).getByRole('table');
  const cells = within(table)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
  expect(cells).toEqual([
    'Grace MbekiEnrolled 23 Dec',
    'Completed 25 Dec',
    '26 Dec',
    '25 Dec',
    '23 Dec',
  ]);
  const phone = within(container).getByRole('list', { hidden: true });
  expect(phone.querySelector('small')?.textContent).toBe('Completed 25 Dec');
});

const show = (...learners: LearnerProgress[]) =>
  renderInTheme(<LearnersList rows={learners.map(toRow)} busy={false} />);
const LATE = aLearner({
  completedAt: null,
  attempt: null,
  dueAt: '2026-12-20T23:59:59.000Z',
  overdue: true,
});

it('tells a phone when it is due only while it is not done', () => {
  show(LATE, { ...LATE, enrolmentId: 'done', completedAt: '2026-12-24T10:00:00.000Z' });
  const captions = screen
    .getAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('small')?.textContent);
  expect(captions).toEqual(['Not started · due 20 Dec', 'Completed 24 Dec']);
});

it('folds what a tablet has no column for under what it belongs to', () => {
  const none = { enrolmentId: 'none', dueAt: null, overdue: false };
  show(LATE, { ...LATE, ...none, attempt: aLearner().attempt });
  const texts = (at: number) =>
    screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[at]?.textContent);
  expect(texts(0)).toEqual(['Grace MbekiOverdueEnrolled 2 Nov', 'Grace MbekiEnrolled 2 Nov']);
  expect(texts(2)).toEqual(['20 DecOverdue', '—']);
  expect(texts(4)?.[0]).toBe('Not yet');
  expect(texts(4)?.[1]).toMatch(/10 min spent$/);
});
