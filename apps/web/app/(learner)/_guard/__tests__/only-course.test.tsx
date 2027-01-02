import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe } from '../../../_api/me';
import { learnerPage } from '../learner-page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));

const COURSE = '8d2e3b63-9f1f-4e6f-8b68-3a2a9a1d1b88';
const OTHER = '9e3f4c74-0a2a-4f7a-9c79-4b3b0b2e2c99';
const at = (courseId?: string) => ({ params: Promise.resolve(courseId ? { courseId } : {}) });
const page = (props: object) => learnerPage(() => <h1>The page</h1>)(props);
const comeFromOtherLms = () =>
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: { ...personWith(), onlyCourse: COURSE } });

beforeEach(() => {
  resetNavigation('/courses');
  resetRequest();
});
afterEach(cleanup);

it('takes who came from another LMS from any other page back to their course', async () => {
  comeFromOtherLms();
  const back = `NEXT_REDIRECT /courses/${COURSE}`;
  await expect(page({})).rejects.toThrow(back);
  await expect(page(at())).rejects.toThrow(back);
  await expect(page(at(OTHER))).rejects.toThrow(back);
});

it('opens the pages of their own course', async () => {
  comeFromOtherLms();
  renderInTheme(await page(at(COURSE.toUpperCase())));
  expect(screen.getByRole('heading').textContent).toBe('The page');
});

it('leaves everybody else where they are', async () => {
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith() });
  renderInTheme(await page(at(OTHER)));
  expect(navigation.redirect).not.toHaveBeenCalled();
});
