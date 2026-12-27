// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { MyCourseList } from '../../../_api/my-course';
import { loadTotals } from '../../_learning/load';
import { currentTheme } from '../../_themes/current';
import { askedCourse } from '../asked-course';

vi.mock('../../_learning/load', () => ({ loadTotals: vi.fn() }));
vi.mock('../../_themes/current', () => ({ currentTheme: vi.fn() }));

const listWith = (activeCourseId?: string | null): Promise<{ ok: true; data: MyCourseList }> =>
  Promise.resolve({ ok: true, data: { items: [], nextCursor: null, activeCourseId } });
const inTheme = (theme: { showsTotals?: true }) =>
  vi.mocked(currentTheme).mockResolvedValue(theme as never);

beforeEach(() => {
  vi.mocked(loadTotals).mockReset();
  vi.mocked(loadTotals).mockResolvedValue({
    ok: true,
    data: { recent: [{ id: 'last', percent: 40 }] },
  } as never);
  inTheme({ showsTotals: true });
});

it.each([
  ['the address', 'asked', 'kept', 'asked'],
  ['the account, when the address names none', undefined, 'kept', 'kept'],
  ['the last visit, when none is kept', undefined, null, 'last'],
  ['the last visit, when the API does not keep one', undefined, undefined, 'last'],
])('opens on the course of %s', async (_what, inAddress, kept, expected) => {
  expect(await askedCourse(inAddress, listWith(kept))).toBe(expected);
});

it('opens on the kept course in a look that does not know the last visit', async () => {
  inTheme({});
  expect(await askedCourse(undefined, listWith('kept'))).toBe('kept');
  expect(await askedCourse(undefined, listWith(null))).toBeNull();
  expect(loadTotals).not.toHaveBeenCalled();
});

it('has none to open on when the list could not be read', async () => {
  inTheme({});
  const failure = { code: 'internal' as const, status: 500, requestId: null };
  expect(await askedCourse(undefined, Promise.resolve({ ok: false, failure }))).toBeNull();
});
