import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress, myCourse } from '../../../test/learning';
import { signedInAs } from '../../../test/me';
import { ITEMS, outline } from '../../../test/outline';
import { renderInTheme } from '../../../test/render';
import type { MyCourse } from '../../_api/my-course';
import { listMyCourses, readMyCourse, readMyOutline, readMyProfile } from '../../_api/learning';
import { loadMe } from '../../_api/me';
import HomePage from '../learner/(home)/page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../test/next-headers')).headersMock);
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../_api/learning', () => ({
  listMyCourses: vi.fn(),
  readMyCourse: vi.fn(),
  readMyOutline: vi.fn(),
  readMyProfile: vi.fn(),
}));

const DOWN = { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } } as const;
const PROFILE = {
  userId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  teams: [],
  skills: [],
  weaknesses: [],
  updatedAt: '2026-12-21T16:48:31.392Z',
};
const named = (id: string, title: string, over: Partial<MyCourse> = {}): MyCourse =>
  ({
    ...myCourse(),
    enrolmentId: `enrolment-${id}`,
    course: { ...myCourse().course, id, title },
    ...over,
  }) as MyCourse;
const BEGUN = named('begun', 'Begun', {
  state: 'in_progress',
  attempt: attemptProgress({ progress: 0.25 }),
  itemCounts: { total: 4, completed: 1 },
});
const NEW = named('new', 'New');

const hasCourses = (items: MyCourse[], nextCursor: string | null = null) =>
  vi.mocked(listMyCourses).mockResolvedValue({ ok: true, data: { items, nextCursor } });
const open = async (course?: string) =>
  renderInTheme(await HomePage({ searchParams: Promise.resolve({ course }) }));
const active = () => within(screen.getByRole('region', { name: 'Active course' }));

beforeEach(() => {
  // Written on Paper. The home of Atlas has a test of its own.
  vi.stubEnv('LEARNER_THEME', 'paper');
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs());
  vi.mocked(readMyProfile).mockResolvedValue({ ok: true, data: PROFILE });
  vi.mocked(readMyOutline).mockResolvedValue({ ok: true, data: outline() });
  vi.mocked(readMyCourse).mockResolvedValue(DOWN);
  hasCourses([NEW, BEGUN]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it('opens on the started course, at its next lesson, with its modules', async () => {
  await open();
  expect(active().getByText('25% done')).toBeTruthy();
  const next = active().getByRole('link', { name: 'Continue Begun' });
  expect(next.getAttribute('href')).toContain(`/items/${ITEMS.objections}`);
  const modules = within(screen.getByRole('list', { name: 'Modules' }));
  expect(modules.getAllByRole('listitem')).toHaveLength(2);
});

it('opens on the course in the address, also one further down the list', async () => {
  await open('new');
  expect(active().getByRole('link', { name: 'Start New' }).getAttribute('href')).toBe(
    '/courses/new',
  );
  cleanup();
  vi.mocked(readMyCourse).mockResolvedValue({ ok: true, data: named('far', 'Far') });
  await open('far');
  expect(active().getByRole('heading', { name: 'Far' })).toBeTruthy();
});

it('goes back to its own choice when the address asks for a course that cannot open', async () => {
  await open('nope');
  expect(active().getByRole('heading', { name: 'Begun' })).toBeTruthy();
});

it('keeps the course when only its modules could not load', async () => {
  vi.mocked(readMyOutline).mockResolvedValue(DOWN);
  await open();
  expect(screen.getByText('The modules could not load.')).toBeTruthy();
  const next = active().getByRole('link', { name: 'Continue Begun' });
  expect(next.getAttribute('href')).toBe('/courses/begun');
});

it('goes on with the lesson added to a finished course', async () => {
  const finished = { state: 'completed', completedAt: '2026-12-08T09:00:00.000Z' } as const;
  hasCourses([named('grown', 'Grown', { ...finished, itemCounts: { total: 3, completed: 2 } })]);
  vi.mocked(readMyOutline).mockResolvedValue({ ok: true, data: outline(finished) });
  await open();
  expect(active().getByText('1 required lesson left')).toBeTruthy();
  const next = active().getByRole('link', { name: 'Continue Grown' });
  expect(next.getAttribute('href')).toContain(`/items/${ITEMS.objections}`);
});
