import { MakerProvider } from '@open-lms/maker-ui';
import type { LearnerProgress } from '@open-lms/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

/** The width decides which of the two is drawn, and there is none here. */
const HIDDEN = { hidden: true } as const;
const NOT_STARTED = aLearner({
  enrolmentId: '33333333-3333-4333-8333-333333333302',
  displayName: 'Asha Rao',
  attempt: null,
});

function show(...learners: LearnerProgress[]) {
  const onOpen = vi.fn();
  renderInTheme(<LearnersList rows={learners.map(toRow)} busy={false} onOpen={onOpen} />);
  return onOpen;
}
const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent);
const phoneRows = () => within(screen.getByRole('list', HIDDEN)).getAllByRole('button', HIDDEN);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('the list of learners', () => {
  it('says only who it is and one word on a phone', () => {
    show(aLearner(), NOT_STARTED);
    expect(phoneRows().map((row) => row.textContent)).toEqual([
      'Grace Mbeki34%',
      'Asha RaoNot started',
    ]);
  });

  it('says beside Done that somebody renews their certificate', () => {
    const completedAt = '2026-01-05T10:00:00.000Z';
    show(aLearner({ completedAt, renewing: true }), aLearner({ ...NOT_STARTED, completedAt }));
    expect(phoneRows().map((row) => row.textContent)).toEqual([
      'Grace MbekiDoneRenewing',
      'Asha RaoDone',
    ]);
    expect(screen.getByRole('cell', { name: 'Done Renewing' })).toBeTruthy();
  });

  it('has due dates only when someone shown has one', () => {
    show(aLearner());
    expect(headers()).toEqual(['Name', 'Progress', 'Last active']);
    cleanup();
    show(aLearner({ dueAt: '2027-01-12T23:59:59.000Z' }), NOT_STARTED);
    expect(headers()).toEqual(['Name', 'Progress', 'Due', 'Last active']);
  });

  it.each([
    ['2026-12-31T23:59:59.000Z', '12 Jan 2027'],
    ['2027-01-01T00:00:00.000Z', '12 Jan'],
  ])('at %s says that somebody is due on %s', (now, name) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
    show(aLearner({ dueAt: '2027-01-12T23:59:59.000Z' }));
    expect(screen.getByRole('cell', { name })).toBeTruthy();
  });

  it('leaves the year out of the dates of this year', () => {
    const year = new Date().getUTCFullYear();
    const at = `${year}-06-12T12:00:00.000Z`;
    show(aLearner({ dueAt: at, attempt: null, completedAt: at }));
    expect(screen.getAllByRole('cell', { name: '12 Jun' })).toHaveLength(2);
    expect(screen.queryByText(/12 Jun \d{4}/)).toBeNull();
  });

  it('opens a person from their name in the table and from their row on a phone', () => {
    const onOpen = show(aLearner());
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Grace Mbeki' }));
    fireEvent.click(phoneRows()[0] as HTMLElement);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Grace Mbeki' }));
  });

  it('shows the reader’s date after hydrating the UTC page', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    vi.useFakeTimers({ now: new Date('2027-02-01T12:00:00.000Z'), toFake: ['Date'] });
    const rows = [toRow(aLearner({ attempt: null, completedAt: '2026-12-24T20:00:00.000Z' }))];
    const page = (
      <MakerProvider>
        <LearnersList rows={rows} busy={false} onOpen={vi.fn()} />
      </MakerProvider>
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(page);
    expect(container.textContent).toContain('24 Dec 2026');
    const onRecoverableError = vi.fn();
    render(page, { container, hydrate: true, onRecoverableError });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toContain('25 Dec 2026');
  });
});
