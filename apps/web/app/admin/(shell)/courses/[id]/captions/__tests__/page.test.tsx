import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, anUploadedVideo, aVideo, COURSE_ID } from '../../../../../../../test/courses';
import { signedInAs } from '../../../../../../../test/me';
import { renderInTheme } from '../../../../../../../test/render';
import { loadMe } from '../../../../../../_api/me';
import { listCaptions } from '../../../../../../_api/video-captions';
import { loadCourseView } from '../../../_course/load';
import CaptionsPage from '../page';

// The real redirect throws too: nothing after it is drawn.
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/admin/courses/${COURSE_ID}/captions`,
}));
vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/video-captions', () => ({ listCaptions: vi.fn() }));
vi.mock('../../../_course/load', () => ({ loadCourseView: vi.fn() }));

const open = (course = aCourse()) => {
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
  return CaptionsPage({ params: Promise.resolve({ id: COURSE_ID }) });
};

beforeEach(() => {
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs('admin'));
  vi.mocked(listCaptions)
    .mockReset()
    .mockResolvedValue({
      ok: true,
      data: { languages: ['de'], savedAt: { de: '2026-05-01T08:00:00.000Z' } },
    });
});
afterEach(cleanup);

describe('the page with the captions of a video', () => {
  it('lists those of the file the course plays', async () => {
    renderInTheme(await open(anUploadedVideo()));
    expect(screen.getByRole('heading', { level: 1, name: 'Captions' })).toBeTruthy();
    expect(screen.getByText('German')).toBeTruthy();
    expect(listCaptions).toHaveBeenCalledWith('55555555-5555-4555-8555-555555555501');
  });

  it.each([
    ['a video at an address', aVideo()],
    ['a link', aCourse()],
    ['nothing in it', aCourse({ content: null })],
  ])('goes back to the course for one with %s', async (_has, course) => {
    await expect(open(course)).rejects.toThrow(new Error(`REDIRECT /admin/courses/${COURSE_ID}`));
    expect(listCaptions).not.toHaveBeenCalled();
  });
});
