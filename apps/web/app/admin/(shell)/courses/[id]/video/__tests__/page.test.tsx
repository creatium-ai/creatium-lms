import type { VideoUpload } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aCoach,
  aCourse,
  anOtherCourse,
  anUploadedVideo,
  aPackageCourse,
  aRoleplay,
  aToolCourse,
  COURSE_ID,
} from '../../../../../../../test/courses';
import { signedInAs } from '../../../../../../../test/me';
import { renderInTheme } from '../../../../../../../test/render';
import { loadMe } from '../../../../../../_api/me';
import { listCaptions } from '../../../../../../_api/video-captions';
import { listVideoUploads } from '../../../../../../_api/video-uploads';
import { loadCourseView } from '../../../_course/load';
import { UPLOAD_COPY } from '../../../_upload/upload-copy';
import VideoPage from '../page';

// The real redirect throws too: nothing after it is drawn.
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/admin/courses/${COURSE_ID}/video`,
}));
vi.mock('../../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../../_api/video-uploads', () => ({ listVideoUploads: vi.fn() }));
vi.mock('../../../../../../_api/video-captions', () => ({ listCaptions: vi.fn() }));
vi.mock('../../../_course/load', () => ({ loadCourseView: vi.fn() }));

const open = (course = aCourse()) => {
  vi.mocked(loadCourseView).mockResolvedValue({ kind: 'course', course });
  return VideoPage({ params: Promise.resolve({ id: COURSE_ID }) });
};

beforeEach(() => {
  vi.mocked(loadMe).mockReset().mockResolvedValue(signedInAs('admin'));
  vi.mocked(listVideoUploads)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { items: [] } });
  vi.mocked(listCaptions)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { languages: [], savedAt: {} } });
});
afterEach(cleanup);

describe('the page that uploads a video', () => {
  it.each([
    ['nothing in it', aCourse({ content: null }), UPLOAD_COPY.upload],
    ['a link', aCourse(), UPLOAD_COPY.upload],
    ['a video', anUploadedVideo(), UPLOAD_COPY.replace],
  ])('opens for a course with %s', async (_has, course, title) => {
    renderInTheme(await open(course));
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
  });

  it.each([
    ['coach', aCoach()],
    ['roleplay', aRoleplay()],
    ['outside tool', aToolCourse()],
    ['SCORM package', aPackageCourse('scorm')],
    ['cmi5 package', aPackageCourse('cmi5')],
    ['type it does not know', anOtherCourse()],
  ])('goes back to the course for a %s', async (_kind, course) => {
    await expect(open(course)).rejects.toThrow(new Error(`REDIRECT /admin/courses/${COURSE_ID}`));
    expect(listVideoUploads).not.toHaveBeenCalled();
  });

  it('says that the captions of the old file go with it, when it has any', async () => {
    renderInTheme(await open(anUploadedVideo()));
    expect(screen.queryByText(UPLOAD_COPY.captionsGo, { exact: false })).toBeNull();
    cleanup();
    vi.mocked(listCaptions).mockResolvedValue({
      ok: true,
      data: { languages: ['de'], savedAt: {} },
    });
    renderInTheme(await open(anUploadedVideo()));
    expect(screen.getByText(UPLOAD_COPY.captionsGo, { exact: false })).toBeTruthy();
  });

  it('shows only the uploads that are for the course itself', async () => {
    const open_ = (fileName: string, place = {}): VideoUpload => ({
      uploadId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
      courseId: COURSE_ID,
      ...place,
      fileName,
      byteSize: 20,
      partSize: 10,
      partCount: 2,
      receivedParts: [1],
      state: 'uploading',
      expiresAt: '2026-12-23T10:00:00.000Z',
    });
    const items = [
      open_('own.mp4'),
      open_('module.mp4', { moduleId: COURSE_ID }),
      open_('lesson.mp4', { itemId: COURSE_ID }),
    ];
    vi.mocked(listVideoUploads).mockResolvedValue({ ok: true, data: { items } });
    renderInTheme(await open());
    expect(screen.getByText('own.mp4')).toBeTruthy();
    expect(screen.queryByText('module.mp4')).toBeNull();
    expect(screen.queryByText('lesson.mp4')).toBeNull();
  });

  it('goes to the modules of a course that has them', async () => {
    const course = aCourse({ content: null, moduleCounts: { modules: 1, items: 0 } });
    await expect(open(course)).rejects.toThrow(
      new Error(`REDIRECT /admin/courses/${COURSE_ID}/content`),
    );
    expect(listVideoUploads).not.toHaveBeenCalled();
  });
});
