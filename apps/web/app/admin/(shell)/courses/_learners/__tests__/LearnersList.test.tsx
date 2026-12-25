import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

afterEach(() => {
  cleanup();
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
  expect(container.textContent).toContain('Completed 24 Dec 2026');
  const onRecoverableError = vi.fn();
  render(page, { container, hydrate: true, onRecoverableError });
  expect(onRecoverableError).not.toHaveBeenCalled();
  const table = within(container).getByRole('table');
  const cells = within(table)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
  expect(cells).toContain('Completed 25 Dec 2026');
  expect(cells).toContain('25 Dec 2026');
  expect(cells).toContain('23 Dec 2026');
  expect(cells).toContain('Due 26 Dec 2026');
  const phone = within(container).getByRole('list', { hidden: true });
  expect(phone.textContent).toContain('Completed 25 Dec 2026 • Due 26 Dec 2026');
  expect(phone.textContent).toContain('Enrolled 23 Dec 2026');
});
