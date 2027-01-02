import type { VideoUpload } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import { aFilm, anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { browserApi, cancelUpload, openUploads, startUpload } from '../../_upload/api';
import { UPLOAD_COPY as U } from '../../_upload/upload-copy';
import { ADD_COPY } from '../_add/add-copy';
import { ContentScreen } from '../ContentScreen';
import { EDITOR_COPY as E } from '../editor-copy';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
// jsdom has no way to read a file.
vi.mock('../../_upload/look', () => ({ problemWith: () => Promise.resolve(null) }));
vi.mock('../../_upload/fingerprint', () => ({ fingerprintOf: () => Promise.resolve('film') }));
vi.mock('../../_upload/api', () => ({
  PUBLISHED_MEANWHILE: 'published_meanwhile',
  startUpload: vi.fn(),
  openUploads: vi.fn(),
  cancelUpload: vi.fn(),
  browserApi: { read: vi.fn(), complete: vi.fn(), send: vi.fn() },
}));
vi.mock('../../_actions/actions', () => ({
  readModulesAction: vi.fn(),
  saveModulesAction: vi.fn(),
}));

const FILM = anItem(3, 'Ladders', { content: aFilm() });
const NEW = anItem(9, 'ladders', { content: aFilm() });
const modulesWith = (items: (typeof FILM)[]) => {
  const { modules, ...rest } = theModules();
  const [first, second] = modules;
  return { ...rest, modules: [first!, { ...second!, items }] };
};
const file = new File(['film'], 'ladders.mp4', { type: 'video/mp4', lastModified: 1000 });
const UPLOAD: VideoUpload = {
  uploadId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  courseId: COURSE_ID,
  moduleId: moduleId(2),
  fileName: file.name,
  byteSize: file.size,
  partSize: file.size,
  partCount: 1,
  receivedParts: [],
  state: 'uploading',
  expiresAt: new Date(Date.now() + 86_000_000).toISOString(),
};

const show = (published: boolean) =>
  renderInTheme(
    <ContentScreen
      course={{ id: COURSE_ID, title: 'Price talk', published }}
      owner="the person changing"
      view={{ kind: 'modules', modules: modulesWith([FILM]) }}
      uploads={[]}
    />,
  );
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const choose = () =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
const inNewLesson = async () => {
  await press(E.addItemTo('Practice'));
  await press(/^Video/);
  await press(ADD_COPY.upload);
};
const overLesson = async () => {
  await press(E.itemActions('Ladders'));
  await userEvent.click(screen.getByRole('menuitem', { name: U.replace }));
};
const asked = () => screen.findByRole('heading', { name: U.liveTitle });
const isDone = () => screen.findByRole('heading', { name: U.doneTitle });
const cancelIt = async () => {
  await press(U.cancel);
  const question = within(screen.getByRole('alertdialog'));
  await userEvent.click(question.getByRole('button', { name: U.cancel }));
};
/** What each completion said of the course. */
const said = () =>
  vi.mocked(browserApi.complete).mock.calls.map(([, wasPublished]) => wasPublished);

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [] } });
  vi.mocked(startUpload).mockImplementation(async (place) => ({
    ok: true,
    data: { ...UPLOAD, moduleId: undefined, ...place },
  }));
  vi.mocked(cancelUpload).mockResolvedValue({ ok: true, data: null });
  vi.mocked(browserApi.read).mockResolvedValue({
    ok: true,
    data: { ...UPLOAD, receivedParts: [1] },
  });
  vi.mocked(browserApi.send).mockResolvedValue({ ok: true, data: null });
  const course = { ...modulesWith([FILM, NEW]), revision: 9 };
  // The course is published by now, whatever this page showed.
  vi.mocked(browserApi.complete).mockImplementation(async (_id, wasPublished) =>
    wasPublished === false
      ? { ok: false, code: 'published_meanwhile' }
      : { ok: true, data: { ...aCourse(), uploaded: { itemId: NEW.id, course } } },
  );
});
afterEach(cleanup);

it.each([
  ['a new lesson', inNewLesson],
  ['a lesson that is there', overLesson],
])(
  'asks before a video for %s goes to learners of a course published meanwhile',
  async (_, open) => {
    show(false);
    await open();
    choose();
    const question = await asked();
    expect(document.activeElement).toBe(question);
    expect(screen.getByRole('dialog').textContent).toContain(U.liveBody);
    expect(screen.getByRole('dialog').textContent).toContain(E.uploadLive);
    expect(said()).toEqual([false]);

    await press(U.putIn);
    await isDone();
    expect(said()).toEqual([false, true]);
    // The file is not sent again.
    expect(browserApi.send).toHaveBeenCalledTimes(1);
  },
);

it('can be canceled there, and says from then on that learners get a file at once', async () => {
  show(false);
  await inNewLesson();
  expect(screen.getByRole('dialog').textContent).not.toContain(E.uploadLive);
  choose();
  await asked();
  await cancelIt();
  expect(await screen.findByText(U.hint)).toBeTruthy();
  expect(screen.getByRole('dialog').textContent).toContain(E.uploadLive);
  expect(said()).toEqual([false]);
  choose();
  await isDone();
  expect(said()).toEqual([false, true]);
});

it('still asks after a cancel that did not work, and says so', async () => {
  vi.mocked(cancelUpload).mockResolvedValue({ ok: false, code: 'conflict' });
  show(false);
  await inNewLesson();
  choose();
  await asked();
  await cancelIt();
  expect(await screen.findByText(U.notCancelled)).toBeTruthy();
  expect(await asked()).toBeTruthy();
});

it('leaves the video among what is not finished when the dialog is closed on the question', async () => {
  show(false);
  await inNewLesson();
  choose();
  await asked();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.refresh).toHaveBeenCalled();
  expect(said()).toEqual([false]);
});

it('does not ask on a page that said it is published', async () => {
  show(true);
  await inNewLesson();
  choose();
  await isDone();
  expect(said()).toEqual([true]);
});
