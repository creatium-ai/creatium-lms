import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { anUploadedVideo, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { UPLOAD_COPY as C } from '../upload-copy';
import { UploadScreen } from '../UploadScreen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => `/admin/courses/${COURSE_ID}/video`,
}));
// jsdom's File cannot be read.
vi.mock('../look', () => ({ problemWith: async () => null }));

const UPLOAD = {
  uploadId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  courseId: COURSE_ID,
  fileName: 'talk.mp4',
  byteSize: 4,
  partSize: 4,
  partCount: 1,
  receivedParts: [1],
  state: 'uploading',
  expiresAt: '2026-12-29T10:00:00.000Z',
} as const;
const completed: string[] = [];

/** Everything is sent. The course was published after the page was opened. */
async function answer(url: string, init?: RequestInit): Promise<Response> {
  if (init?.method !== 'POST') {
    return Response.json(UPLOAD);
  }
  completed.push(new URL(url, 'https://lms.example.org').search);
  return url.endsWith('?wasPublished=true')
    ? Response.json(anUploadedVideo())
    : Response.json({ error: { code: 'conflict', paths: ['wasPublished'] } }, { status: 409 });
}

beforeEach(() => {
  completed.length = 0;
  vi.stubGlobal('fetch', vi.fn(answer));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('says that the course is live now, and puts the video in at a second press', async () => {
  const course = { id: COURSE_ID, title: 'Course', published: false };
  const { container } = renderInTheme(
    <UploadScreen course={course} has="link" open={[{ ...UPLOAD, receivedParts: [1] }]} />,
  );
  expect(screen.queryByText(C.published)).toBeNull();
  const picker = container.querySelector<HTMLInputElement>('input[type=file]');
  await userEvent.upload(
    picker as HTMLInputElement,
    new File(['abcd'], 'talk.mp4', { type: 'video/mp4' }),
  );

  const title = await screen.findByRole('heading', { name: C.liveTitle });
  expect(document.activeElement).toBe(title);
  expect(screen.getByRole('alert').textContent).toContain(C.liveBody);
  expect(screen.getByText(C.published)).toBeTruthy();
  expect(screen.getByText('talk.mp4')).toBeTruthy();
  expect(screen.getByRole('button', { name: C.cancel })).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=false']);

  await userEvent.click(screen.getByRole('button', { name: C.putIn }));
  expect(await screen.findByRole('heading', { name: C.doneTitle })).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=false', '?wasPublished=true']);
});
