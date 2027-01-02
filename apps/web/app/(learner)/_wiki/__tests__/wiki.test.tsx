import type { PageDoc } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID, myCourse } from '../../../../test/learning';
import { signedInAs } from '../../../../test/me';
import { resetRequest } from '../../../../test/next-headers';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { fetchMyWiki, fetchMyWikiDate } from '../../../_api/course-wiki';
import { readMyCourse } from '../../../_api/learning';
import { loadMe } from '../../../_api/me';
import WikiRoute from '../../courses/[courseId]/wiki/page';
import { loadWikiLink } from '../load';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/headers', async () => (await import('../../../../test/next-headers')).headersMock);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/course-wiki', () => ({ fetchMyWiki: vi.fn(), fetchMyWikiDate: vi.fn() }));
vi.mock('../../../_api/learning', () => ({ readMyCourse: vi.fn(), readMyOutline: vi.fn() }));

const PICTURE = '7a7a7a7a-0000-4000-8000-000000000001';
const doc: PageDoc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Refunds take 30 days.' }] },
    { type: 'image', attrs: { pictureId: PICTURE, alt: 'The form' } },
  ],
};
const page = { doc, editedAt: '2026-12-14T09:00:00.000Z' };
const answers = (data: { page: typeof page | null }) =>
  vi.mocked(fetchMyWiki).mockResolvedValue({ ok: true, data });
const dated = (data: { page: { editedAt: string } | null }) =>
  vi.mocked(fetchMyWikiDate).mockResolvedValue({ ok: true, data });
const fails = (status: number, code: 'internal' | 'not_found') => {
  const answer = { ok: false as const, failure: { code, status, requestId: null } };
  vi.mocked(fetchMyWiki).mockResolvedValue(answer);
  vi.mocked(fetchMyWikiDate).mockResolvedValue(answer);
};
const open = async () =>
  renderInTheme(await WikiRoute({ params: Promise.resolve({ courseId: COURSE_ID }) }));

beforeEach(() => {
  resetNavigation(`/courses/${COURSE_ID}/wiki`);
  resetRequest();
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs());
  vi.mocked(readMyCourse).mockReset().mockResolvedValue({ ok: true, data: myCourse() });
  answers({ page });
});
afterEach(cleanup);

describe('the way to the wiki of a course', () => {
  it('is under the course once something is written', async () => {
    vi.mocked(fetchMyWiki).mockClear();
    dated({ page: { editedAt: page.editedAt } });
    renderInTheme(await loadWikiLink(COURSE_ID));
    const link = screen.getByRole('link', { name: 'Read the course wiki' });
    expect(link.getAttribute('href')).toContain(`/courses/${COURSE_ID}/wiki`);
    expect(screen.getByRole('region', { name: 'Course wiki' }).textContent).toContain('Updated');
    expect(fetchMyWiki).not.toHaveBeenCalled();
  });

  it('is not there without one, or when it cannot be read', async () => {
    dated({ page: null });
    expect(await loadWikiLink(COURSE_ID)).toBeNull();
    fails(500, 'internal');
    expect(await loadWikiLink(COURSE_ID)).toBeNull();
    vi.mocked(fetchMyWikiDate).mockRejectedValue(new Error('lost'));
    expect(await loadWikiLink(COURSE_ID)).toBeNull();
  });
});

describe('the wiki of a course for a learner', () => {
  it('is the page to read, with its pictures and a way back, and nothing to write with', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Course wiki');
    expect(screen.getByText('Refunds take 30 days.')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'The form' }).getAttribute('src')).toContain(
      `/learner-api/me/courses/${COURSE_ID}/wiki/pictures/${PICTURE}`,
    );
    expect(screen.getByRole('link', { name: /Fire safety at work/ })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each([
    ['nothing is written', () => answers({ page: null })],
    ['the course closed meanwhile', () => fails(404, 'not_found')],
  ])('is not there when %s', async (_why, given) => {
    given();
    await open();
    expect(screen.queryByText('Refunds take 30 days.')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe('Course wiki');
  });
});
