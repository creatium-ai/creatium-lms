import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
/** What the LMS answers to each try to cancel. */
const cancels: number[] = [];

/** Everything is sent. The course was published after the page was opened. */
async function answer(url: string, init?: RequestInit): Promise<Response> {
  if (init?.method === 'DELETE') {
    const status = cancels.shift() ?? 204;
    return status === 204
      ? new Response(null, { status })
      : Response.json({ error: { code: 'conflict' } }, { status });
  }
  if (init?.method !== 'POST' || url.endsWith('/video-uploads')) {
    return Response.json(UPLOAD);
  }
  completed.push(new URL(url, 'https://lms.example.org').search);
  return url.endsWith('?wasPublished=true')
    ? Response.json(anUploadedVideo())
    : Response.json({ error: { code: 'conflict', paths: ['wasPublished'] } }, { status: 409 });
}

beforeEach(() => {
  completed.length = 0;
  cancels.length = 0;
  vi.stubGlobal('fetch', vi.fn(answer));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pageOf = (published: boolean) => (
  <UploadScreen
    course={{ id: COURSE_ID, title: 'Course', published }}
    has="link"
    open={[{ ...UPLOAD, receivedParts: [1] }]}
  />
);
const choose = (container: HTMLElement) =>
  userEvent.upload(
    container.querySelector<HTMLInputElement>('input[type=file]') as HTMLInputElement,
    new File(['abcd'], 'talk.mp4', { type: 'video/mp4' }),
  );
const asked = () => screen.findByRole('heading', { name: C.liveTitle });
const putIn = () => userEvent.click(screen.getByRole('button', { name: C.putIn }));
/** Presses "Cancel upload", and once more in the question that comes. */
const cancelIt = async () => {
  await userEvent.click(screen.getByRole('button', { name: C.cancel }));
  const question = await screen.findByRole('alertdialog', { name: C.cancelTitle });
  await userEvent.click(within(question).getByRole('button', { name: C.cancel }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
};
const isDone = () => screen.findByRole('heading', { name: C.doneTitle });

it('says that the course is live now, and puts the video in at a second press', async () => {
  const { container } = renderInTheme(pageOf(false));
  expect(screen.queryByText(C.published)).toBeNull();
  await choose(container);

  expect(document.activeElement).toBe(await asked());
  expect(screen.getByRole('alert').textContent).toContain(C.liveBody);
  expect(screen.getByRole('alert').textContent).toContain(
    'This course was published during the upload.',
  );
  expect(screen.getByText(C.published)).toBeTruthy();
  expect(screen.getByText('talk.mp4')).toBeTruthy();
  expect(screen.getByRole('button', { name: C.cancel })).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=false']);

  await putIn();
  expect(await isDone()).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=false', '?wasPublished=true']);
});

it('still asks, and still has the video, once the page has read the course again', async () => {
  const { container, rerender } = renderInTheme(pageOf(false));
  await choose(container);
  await asked();
  rerender(pageOf(true));
  expect(await asked()).toBeTruthy();
  expect(screen.getAllByText(C.published)).toHaveLength(1);
  await putIn();
  expect(await isDone()).toBeTruthy();
});

it('says that it was not canceled, and cancels at the next try without adding the video', async () => {
  cancels.push(409, 204);
  const { container } = renderInTheme(pageOf(false));
  await choose(container);
  await asked();

  await cancelIt();
  expect(await screen.findByText(C.notCancelled)).toBeTruthy();
  expect(await asked()).toBeTruthy();

  await cancelIt();
  expect(await screen.findByText(C.cancelled)).toBeTruthy();
  expect(screen.queryByText(C.notCancelled)).toBeNull();
  expect(screen.queryByRole('heading', { name: C.liveTitle })).toBeNull();
  expect(completed).toEqual(['?wasPublished=false']);
});

it('asks again if a refreshed draft is published during the next upload', async () => {
  const { container, rerender } = renderInTheme(pageOf(false));
  await choose(container);
  await asked();
  await cancelIt();
  expect(screen.getByText(C.published)).toBeTruthy();

  rerender(pageOf(false));
  expect(screen.queryByText(C.published)).toBeNull();
  await choose(container);
  expect(await asked()).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=false', '?wasPublished=false']);
});

it('takes the same file without a question on a page that was opened anew', async () => {
  const { container } = renderInTheme(pageOf(true));
  await choose(container);
  expect(await isDone()).toBeTruthy();
  expect(completed).toEqual(['?wasPublished=true']);
});
