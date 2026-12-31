import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse } from '../../../../../../test/courses';
import { COURSE_ID } from '../../../../../../test/learning';
import { signedInAs } from '../../../../../../test/me';
import { resetRequest } from '../../../../../../test/next-headers';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { ITEMS, only, outline } from '../../../../../../test/outline';
import { renderInTheme } from '../../../../../../test/render';
import type { FailureCode } from '../../../../../_api/call';
import { openPreviewItem, readPreviewOutline } from '../../../../../_api/course-preview';
import { loadCourse } from '../../../../../_api/courses';
import { loadMe } from '../../../../../_api/me';
import CoursePage, { generateMetadata as courseTitle } from '../(course)/page';
import ItemPage, { generateMetadata as itemTitle } from '../items/[itemId]/page';
import PreviewLayout from '../layout';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock(
  'next/headers',
  async () => (await import('../../../../../../test/next-headers')).headersMock,
);
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_api/courses', () => ({ loadCourse: vi.fn() }));
vi.mock('../../../../../_api/course-preview', () => ({
  readPreviewOutline: vi.fn(),
  openPreviewItem: vi.fn(),
}));

const course = { params: Promise.resolve({ courseId: COURSE_ID }) };
const item = (itemId: string = ITEMS.pricing, query: Record<string, string> = {}) => ({
  params: Promise.resolve({ courseId: COURSE_ID, itemId }),
  searchParams: Promise.resolve(query),
});
const draw = async (page: Promise<ReactNode>) =>
  renderInTheme(PreviewLayout({ children: await page }));
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const refuses = (code: FailureCode, status: number) =>
  vi
    .mocked(readPreviewOutline)
    .mockResolvedValue({ ok: false, failure: { code, status, requestId: null } });

beforeEach(() => {
  resetNavigation(`/courses/${COURSE_ID}/preview`);
  resetRequest();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  vi.mocked(loadCourse).mockReset().mockResolvedValue({ ok: true, data: aCourse() });
  vi.mocked(openPreviewItem).mockReset();
  vi.mocked(readPreviewOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
});
afterEach(() => {
  expect(openPreviewItem).not.toHaveBeenCalled();
  cleanup();
  vi.unstubAllGlobals();
});

describe('the pages of a preview', () => {
  it('show the course, with what it is about and lessons that stay in the preview', async () => {
    await draw(CoursePage(course));
    expect(heading()).toBe('Sales onboarding');
    // A look can have it once for a phone and once for a wider page. Its CSS shows one of them.
    expect(screen.getAllByText(aCourse().description!)).not.toHaveLength(0);
    expect(screen.getByText('Preview. Nothing is saved.')).toBeTruthy();
    const go = screen.getByRole('link', { name: /^(Start|Continue)/ });
    expect(go.getAttribute('href')).toMatch(`/courses/${COURSE_ID}/preview/items/`);
    expect((await courseTitle(course)).title).toContain('Preview: Sales onboarding');
  });

  it('show a course of one lesson as that lesson', async () => {
    const data = only(ITEMS.pricing);
    vi.mocked(readPreviewOutline).mockResolvedValue({ ok: true, data });
    await draw(CoursePage(course));
    expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
  });

  it('show one lesson', async () => {
    await draw(ItemPage(item()));
    expect(heading()).toBe('Our pricing page');
    expect((await itemTitle(item())).title).toContain('Preview: Our pricing page');
  });

  it('say when the page on another site did not open', async () => {
    await draw(ItemPage(item(ITEMS.pricing, { open: 'failed' })));
    expect(screen.getByText('The page could not be opened. Try again.')).toBeTruthy();
  });

  it.each<[FailureCode, number, string]>([
    ['not_found', 404, 'This course does not exist'],
    ['forbidden', 403, 'This course does not exist'],
    ['unreachable', 0, 'We could not reach the server'],
    ['internal', 500, 'Something went wrong'],
  ])('say why when the course answers %s', async (code, status, title) => {
    refuses(code, status);
    await draw(CoursePage(course));
    expect(heading()).toBe(title);
    cleanup();
    await draw(ItemPage(item()));
    expect(heading()).toBe(title);
    expect((await courseTitle(course)).title).not.toContain('Preview');
  });
});
