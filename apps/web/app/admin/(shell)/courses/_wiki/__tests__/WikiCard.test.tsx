import type { CourseWiki } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { fetchCourseWiki, startCourseWiki } from '../../../../../_api/course-wiki';
import type { PageWriterProps } from '../../_write/PageWriter';
import { loadWikiCard } from '../load';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../../../_api/course-wiki', () => ({
  fetchCourseWiki: vi.fn(),
  startCourseWiki: vi.fn(),
}));
vi.mock('../../_write/Writer', () => ({
  Writer: ({ title, pageId, isInPlace, onClose }: PageWriterProps) => (
    <div role="dialog" aria-label={title} data-page={pageId} data-in-place={isInPlace}>
      <button type="button" onClick={() => void onClose()}>
        Done
      </button>
    </div>
  ),
}));

const PAGE = {
  id: '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01',
  isEmpty: false,
  editedAt: '2026-12-14T09:00:00.000Z',
  editedBy: 'Asha Rao',
};
const answerOf = (page: CourseWiki['page']) => ({ ok: true, data: { page } }) as const;
const lost = { ok: false, kind: 'unavailable', reason: 'network' } as const;

async function show(page: CourseWiki['page'], published = true) {
  vi.mocked(fetchCourseWiki).mockResolvedValueOnce(answerOf(page));
  renderInTheme(await loadWikiCard(aCourse({ id: COURSE_ID, published })));
  return screen.getByRole('group', { name: 'Course wiki' });
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  resetNavigation();
  vi.mocked(fetchCourseWiki).mockReset();
  vi.mocked(startCourseWiki).mockReset();
});
afterEach(cleanup);

describe('the wiki of a course for its authors', () => {
  it('says who wrote last and when, and who sees it', async () => {
    const card = await show(PAGE);
    expect(card.textContent).toContain('Changed 14 Dec 2026 by Asha Rao');
    expect(card.textContent).toContain('Learners see every change right away.');
    cleanup();
    const draft = await show({ ...PAGE, editedBy: null }, false);
    expect(draft.textContent).toContain('Learners see it once the course is published.');
    expect(draft.textContent).not.toMatch(/by|null/);
  });

  it('opens the page it has to write in place, and reads it again after', async () => {
    await show(PAGE);
    press('Edit');
    const writer = screen.getByRole('dialog', { name: 'Course wiki' });
    expect([writer.dataset.page, writer.dataset.inPlace]).toEqual([PAGE.id, 'true']);
    expect(startCourseWiki).not.toHaveBeenCalled();
    fireEvent.click(within(writer).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigation.refresh).toHaveBeenCalledOnce();
  });

  it('makes the page the first time', async () => {
    const card = await show(null);
    expect(card.textContent).not.toContain('Changed');
    vi.mocked(startCourseWiki).mockResolvedValueOnce(answerOf({ ...PAGE, isEmpty: true }));
    press('Write');
    expect((await screen.findByRole('dialog')).dataset.page).toBe(PAGE.id);
    expect(startCourseWiki).toHaveBeenCalledExactlyOnceWith(COURSE_ID);
  });

  it('says so when it did not open', async () => {
    await show(null);
    vi.mocked(startCourseWiki).mockResolvedValueOnce(lost);
    press('Write');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The wiki did not open. Try again.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when it cannot be loaded, and shows nothing to who may not', async () => {
    vi.mocked(fetchCourseWiki).mockResolvedValueOnce(lost);
    renderInTheme(await loadWikiCard(aCourse()));
    expect(screen.getByText('We could not load the wiki.')).toBeTruthy();
    vi.mocked(fetchCourseWiki).mockResolvedValueOnce({ ok: false, kind: 'forbidden' });
    expect(await loadWikiCard(aCourse())).toBeNull();
  });
});
