import type { PollReport } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { aPoll, CALLS, LIST, resultsOf } from '../../../../../../test/poll';
import { renderInTheme } from '../../../../../../test/render';
import { POLL_EXPORT, POLL_REPORT as C } from '../copy';
import { PollScreen } from '../PollScreen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/admin/analytics',
}));

const show = (report: Partial<PollReport> = {}) =>
  renderInTheme(
    <PollScreen
      view={{
        kind: 'poll',
        courseId: 'c1',
        itemId: 'i1',
        course: 'Price talk',
        report: {
          title: 'Your say',
          content: aPoll(),
          results: resultsOf(1, 3),
          people: null,
          ...report,
        },
      }}
    />,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows how many picked each answer, and says that nobody is named', () => {
  show();
  expect(screen.getAllByRole('definition').map((one) => one.textContent)).toEqual([
    '1',
    '25%',
    '3',
    '75%',
  ]);
  expect(screen.getByText('4 people answered')).toBeTruthy();
  expect(screen.getByText(C.anonymous)).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByRole('link', { name: 'Price talk' }).getAttribute('href')).toBe(
    '/admin/analytics/c1?course=Price+talk',
  );
});

it('says that results come later, with no number, before enough people answered', () => {
  show({ results: resultsOf(0, 0) });
  expect(screen.getByText(C.tooFew)).toBeTruthy();
  expect(screen.queryByRole('definition')).toBeNull();
  expect(screen.queryByText(/people answered$/)).toBeNull();
  cleanup();
  show({ content: aPoll({ withNames: true }), results: resultsOf(0, 0), people: [] });
  expect(screen.queryByText(C.tooFew)).toBeNull();
  expect(screen.getByText('0 people answered')).toBeTruthy();
});

it('names people only for a poll with names', () => {
  const person = { userId: 'u1', displayName: 'Ada Holm', email: null };
  const unnamed = { userId: 'u2', displayName: null, email: 'bo@example.org' };
  show({
    content: aPoll({ withNames: true, many: true }),
    people: [
      { ...person, optionIds: [LIST.id, CALLS.id] },
      { ...unnamed, optionIds: [LIST.id] },
    ],
  });
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
  expect(rows.map((row) => row.textContent)).toEqual([
    `Ada Holm${CALLS.text}, ${LIST.text}`,
    `bo@example.org${LIST.text}`,
  ]);
  expect(screen.queryByText(C.anonymous)).toBeNull();
});

it('says why there is no file, and offers none before anybody answered', async () => {
  const get = vi.fn(async () => new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', get);
  const { unmount } = show();
  await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  expect(get).toHaveBeenCalledWith('/admin/analytics/c1/polls/i1/export');
  expect((await screen.findByRole('alert')).textContent).toContain(POLL_EXPORT.gone);
  unmount();
  show({ results: resultsOf(0, 0) });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export CSV' }).disabled).toBe(true);
});
