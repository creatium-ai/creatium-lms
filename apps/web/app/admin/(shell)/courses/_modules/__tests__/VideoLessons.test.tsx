import type { SaveModulesBody, VideoUpload } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompletedUpload } from '../../../../../_api/course-shape';
import { aCourse, COURSE_ID } from '../../../../../../test/courses';
import {
  aFilm,
  anItem,
  itemId,
  moduleId,
  savedModules,
  theModules,
} from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { saveModulesAction } from '../../_actions/actions';
import { LIBRARY_COPY } from '../../_library/copy';
import { browserApi, cancelUpload, openUploads, startUpload, type Answer } from '../../_upload/api';
import { remember } from '../../_upload/same-file';
import { refusalText, UPLOAD_COPY as U } from '../../_upload/upload-copy';
import { ADD_COPY, ADD_LABEL } from '../_add/add-copy';
import { ContentScreen } from '../ContentScreen';
import { EDITOR_COPY as E, VIDEO_WORDS } from '../editor-copy';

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

const COURSE = { id: COURSE_ID, title: 'Price talk', published: true };
const FILM = anItem(3, 'Ladders', { content: aFilm() });
const modules = () => {
  const [first, second] = theModules().modules;
  return theModules({ modules: [first!, { ...second!, items: [FILM] }] });
};
const file = new File(['film'], 'ladders.mp4', { type: 'video/mp4', lastModified: 1000 });
const upload = (over: Partial<VideoUpload> = {}): VideoUpload => ({
  uploadId: '5f0c2a52-8f0e-4d5e-9a57-2f1f8f0c0a11',
  courseId: COURSE_ID,
  fileName: file.name,
  byteSize: file.size,
  partSize: 2,
  partCount: 2,
  receivedParts: [],
  state: 'uploading',
  expiresAt: new Date(Date.now() + 86_000_000).toISOString(),
  ...over,
});
const inModule = (over: Partial<VideoUpload> = {}) => upload({ moduleId: moduleId(2), ...over });
const NEW = anItem(9, 'ladders', { content: aFilm() });
/** The course once the video is the last lesson of its second module. */
const withNew = (): CompletedUpload => {
  const { modules: all, ...rest } = modules();
  const [first, second] = all;
  const course = { ...rest, revision: 9, modules: [first!, { ...second!, items: [FILM, NEW] }] };
  return { ...aCourse(), uploaded: { itemId: NEW.id, course } };
};

const show = (uploads: VideoUpload[] = []) =>
  renderInTheme(
    <ContentScreen
      course={COURSE}
      owner="the person changing"
      view={{ kind: 'modules', modules: modules() }}
      uploads={uploads}
    />,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const choose = (chosen = file) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [chosen] } });
const dialog = () => screen.getByRole('dialog');
const startNew = async (module = 'Practice') => {
  await press(E.addItemTo(module));
  await press(/^Video/);
  await press(ADD_COPY.upload);
};
const isDone = () => screen.findByRole('heading', { name: U.doneTitle });
const row = (title: string) => button(E.itemActions(title)).closest('[data-item]')!.textContent;
/** A part that only ends when it is stopped, as over a slow line. */
const never: typeof browserApi.send = (_part, _onSent, signal) =>
  new Promise<Answer<null>>((resolve) => {
    signal.addEventListener('abort', () => resolve({ ok: false, code: 'unreachable' }));
  });

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [] } });
  vi.mocked(startUpload).mockImplementation(async (place) => ({ ok: true, data: upload(place) }));
  vi.mocked(cancelUpload).mockResolvedValue({ ok: true, data: null });
  vi.mocked(browserApi.read).mockResolvedValue({
    ok: true,
    data: inModule({ receivedParts: [1] }),
  });
  vi.mocked(browserApi.send).mockResolvedValue({ ok: true, data: null });
  vi.mocked(browserApi.complete).mockResolvedValue({ ok: true, data: withNew() });
  vi.mocked(saveModulesAction).mockImplementation((_, body) =>
    Promise.resolve({ kind: 'modules', modules: savedModules(body as SaveModulesBody) }),
  );
});
afterEach(cleanup);

describe('a new lesson from an uploaded video', () => {
  it('is one of three ways to add a video, and of a video only', async () => {
    show();
    await press(E.addItemTo('Practice'));
    await press(/^Coach/);
    expect(screen.queryByRole('button', { name: ADD_COPY.upload })).toBeNull();
    await press(ADD_COPY.back);
    await press(/^Video/);
    expect(button(ADD_LABEL.video)).toBeTruthy();
    expect(document.querySelector('[data-preview]')).toBeTruthy();
    await press(ADD_COPY.upload);
    expect(document.activeElement).toBe(button(ADD_COPY.upload));
    expect(screen.queryByRole('button', { name: ADD_LABEL.video })).toBeNull();
    expect(screen.queryByRole('textbox', { name: ADD_COPY.link })).toBeNull();
    expect(document.querySelector('[data-preview]')).toBeNull();
    expect(dialog().textContent).toContain(E.uploadLive);
  });

  it('keeps the link that was typed for whoever goes back to it', async () => {
    show();
    await press(E.addItemTo('Practice'));
    await press(/^Video/);
    const link = () => screen.getByRole<HTMLInputElement>('textbox', { name: ADD_COPY.link });
    fireEvent.change(link(), { target: { value: 'https://files.example.org/a.mp4' } });
    await press(ADD_COPY.upload);
    await press(ADD_COPY.link);
    expect(link().value).toBe('https://files.example.org/a.mp4');
  });

  it('goes to its module at once, and is a row that says what it is', async () => {
    show();
    await startNew();
    choose();
    await isDone();
    expect(saveModulesAction).not.toHaveBeenCalled();
    expect(vi.mocked(startUpload).mock.calls).toEqual([
      [
        { courseId: COURSE_ID, moduleId: moduleId(2) },
        { fileName: 'ladders.mp4', byteSize: 4 },
      ],
    ]);
    expect(dialog().textContent).toContain('ladders.mp4');
    await press(E.done);
    expect(document.activeElement).toBe(button(E.itemActions('ladders')));
    expect(row('ladders')).toContain(LIBRARY_COPY.uploaded);
  });

  it.each([
    ['the button', () => press(E.done)],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('gets a name for learners before the dialog closes with %s', async (_how, close) => {
    vi.mocked(browserApi.complete).mockResolvedValue({ ok: true, data: withNew() });
    show();
    await startNew();
    choose();
    await isDone();
    const name = within(dialog()).getByRole<HTMLInputElement>('textbox', { name: ADD_COPY.name });
    expect(name.value).toBe('ladders');
    await userEvent.clear(name);
    await userEvent.type(name, 'Climb a ladder safely');
    await close();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(row('Climb a ladder safely')).toContain('Climb a ladder safely');
    await press('Save changes');
    const [, body] = vi.mocked(saveModulesAction).mock.calls[0] ?? [];
    const last = (body as SaveModulesBody).modules[1]?.items.at(-1);
    expect(last).toMatchObject({ id: NEW.id, title: 'Climb a ladder safely' });
  });

  it.each([
    ['Unit 1\tSafety', 'Unit 1 Safety'],
    ['   ', 'ladders'],
  ])('is sent under a name that can be stored when %j is pasted', async (pasted, stored) => {
    vi.mocked(browserApi.complete).mockResolvedValue({ ok: true, data: withNew() });
    show();
    await startNew();
    choose();
    await isDone();
    const name = within(dialog()).getByRole('textbox', { name: ADD_COPY.name });
    await userEvent.clear(name);
    await userEvent.paste(pasted);
    await press(E.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(row(stored)).toContain(stored);
    // With a blank name there is nothing to save yet.
    await press(E.newModule);
    await press('Save changes');
    const [, body] = vi.mocked(saveModulesAction).mock.calls[0] ?? [];
    const last = (body as SaveModulesBody).modules[1]?.items.at(-1);
    expect(last).toMatchObject({ id: NEW.id, title: stored });
  });

  it('saves a new module first, as it needs an id to send to', async () => {
    show();
    await press(E.newModule);
    await startNew('Module 3');
    choose();
    await isDone();
    expect(vi.mocked(startUpload).mock.calls[0]?.[0]).toEqual({
      courseId: COURSE_ID,
      moduleId: moduleId(101),
    });
  });

  it('closes and says why when what was changed could not be saved', async () => {
    vi.mocked(saveModulesAction).mockResolvedValue({ kind: 'forbidden' });
    show();
    await press(E.newModule);
    await startNew();
    choose();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('alert').textContent).toMatch(/no longer change this course/);
    expect(startUpload).not.toHaveBeenCalled();
  });

  it('goes on with what is open for this module, and with nothing for another place', async () => {
    const others = [
      upload({ uploadId: 'of the course' }),
      upload({ uploadId: 'of a lesson', itemId: itemId(3) }),
      inModule({ uploadId: 'of another module', moduleId: moduleId(1) }),
    ];
    const half = inModule({ receivedParts: [1] });
    // This browser sent the same file to each of them.
    await Promise.all([...others, half].map(({ uploadId }) => remember(uploadId, file)));
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [...others, half] } });
    show();
    await startNew();
    choose();
    await isDone();
    expect(startUpload).not.toHaveBeenCalled();
    const sent = vi.mocked(browserApi.send).mock.calls.map(([part]) => part);
    expect(sent).toMatchObject([{ uploadId: half.uploadId, partNumber: 2 }]);

    await press(E.another);
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: others } });
    await press(/^Video/);
    await press(ADD_COPY.upload);
    choose();
    await isDone();
    expect(startUpload).toHaveBeenCalledTimes(1);
  });

  it('does not join a file to what another browser sent, however alike they look', async () => {
    const theirs = inModule({ uploadId: 'of someone else', receivedParts: [1] });
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [theirs] } });
    show();
    await startNew();
    choose();
    await isDone();
    expect(startUpload).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(browserApi.send).mock.calls.map(([part]) => part.uploadId);
    expect(sent).toEqual([upload().uploadId, upload().uploadId]);
  });

  describe('after a refusal', () => {
    const refusedOnce = async () => {
      const full = { ok: false, code: 'company_storage_limit', limit: 62 } as const;
      vi.mocked(browserApi.send).mockResolvedValueOnce(full).mockResolvedValueOnce(full);
      show();
      await startNew();
      choose();
      expect(await screen.findByText(/62 MB/)).toBeTruthy();
      vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [inModule()] } });
    };

    it('goes to the module that is chosen by then', async () => {
      await refusedOnce();
      await userEvent.click(screen.getByRole('combobox', { name: E.into }));
      await userEvent.click(screen.getByRole('option', { name: /The basics/ }));
      choose();
      await isDone();
      expect(vi.mocked(startUpload).mock.calls.map(([place]) => place.moduleId)).toEqual([
        moduleId(2),
        moduleId(1),
      ]);
    });

    it('makes no second lesson when another browser finished the first meanwhile', async () => {
      await refusedOnce();
      vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [] } });
      vi.mocked(browserApi.read).mockResolvedValue({ ok: false, code: 'not_found' });
      choose();
      await isDone();
      expect(startUpload).toHaveBeenCalledTimes(1);
      await press(E.done);
      expect(row('ladders')).toContain(LIBRARY_COPY.uploaded);
    });

    it('saves a lesson that was added meanwhile before it goes on', async () => {
      await refusedOnce();
      await press(ADD_COPY.back);
      await press(/^Web page/);
      const link = screen.getAllByRole('textbox')[0]!;
      fireEvent.change(link, { target: { value: 'https://learn.example.org/extra' } });
      await press(ADD_LABEL.link);
      await press(ADD_COPY.back);
      await press(/^Video/);
      await press(ADD_COPY.upload);
      choose();
      await isDone();
      expect(saveModulesAction).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(vi.mocked(saveModulesAction).mock.calls[0]?.[1])).toContain('/extra');
      // The same place and the same file: the upload that was refused goes on.
      expect(startUpload).toHaveBeenCalledTimes(1);
    });
  });

  it('starts nothing while it cannot tell what is open, and offers to try again', async () => {
    const half = inModule({ receivedParts: [1] });
    await remember(half.uploadId, file);
    vi.mocked(openUploads).mockResolvedValueOnce({ ok: false, code: 'unreachable' });
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [half] } });
    show();
    await startNew();
    choose();
    expect(await screen.findByText(/could not be reached/)).toBeTruthy();
    expect(startUpload).not.toHaveBeenCalled();
    await press(U.tryAgain);
    await isDone();
    expect(startUpload).not.toHaveBeenCalled();
    expect(browserApi.send).toHaveBeenCalledTimes(1);
  });

  it('pauses, and asks before the dialog closes on a video that is being sent', async () => {
    vi.mocked(browserApi.send).mockImplementation(never);
    show();
    await startNew();
    choose();
    await screen.findByRole('progressbar');
    expect(screen.queryByRole('button', { name: ADD_COPY.back })).toBeNull();
    await press(U.pause);
    expect(button(U.carryOn)).toBeTruthy();
    vi.mocked(browserApi.read).mockResolvedValue({ ok: true, data: inModule() });
    await press(U.carryOn);
    await screen.findByRole('button', { name: U.pause });
    await userEvent.keyboard('{Escape}');
    expect(screen.getByText(U.leaveTitle)).toBeTruthy();
    await press(U.leave);
    expect(screen.queryByRole('dialog')).toBeNull();
    // The page then shows it among what is not finished.
    expect(router.refresh).toHaveBeenCalled();
  });

  it('is cancelled after a question, and another file can be chosen', async () => {
    vi.mocked(browserApi.send).mockImplementation(never);
    show();
    await startNew();
    choose();
    await screen.findByRole('progressbar');
    await press(U.cancel);
    const question = within(screen.getByRole('alertdialog'));
    await userEvent.click(question.getByRole('button', { name: U.cancel }));
    await waitFor(() => expect(cancelUpload).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(U.hint)).toBeTruthy();
  });

  it('has ended when its module was removed, and the page is read again', async () => {
    vi.mocked(browserApi.complete).mockResolvedValue({ ok: false, code: 'not_found' });
    show();
    await startNew();
    choose();
    expect(await screen.findByText(VIDEO_WORDS.not_found!)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('offers lesson-specific advice when no upload can be cancelled', async () => {
    vi.mocked(startUpload).mockResolvedValue({ ok: false, code: 'conflict' });
    show();
    await startNew();
    choose();
    const advice = await screen.findByText(/wait a few minutes and choose the file again/i);
    expect(advice.textContent).toMatch(
      /started this lesson with other content.*create a new lesson/i,
    );
    expect(advice.textContent).not.toMatch(/add the video as a lesson|cancel/i);
  });

  it('says why the module takes no more', async () => {
    vi.mocked(startUpload).mockResolvedValue({ ok: false, code: 'module_full' });
    show();
    await startNew();
    choose();
    expect(await screen.findByText(VIDEO_WORDS.module_full!)).toBeTruthy();
  });

  it('leads to the deleted courses when the storage is full, before a file goes and after', async () => {
    const full = { ok: false, code: 'company_storage_limit', limit: 500 } as const;
    const deleted = () => screen.findByRole('link', { name: 'See deleted courses' });
    vi.mocked(startUpload).mockResolvedValueOnce(full);
    show();
    await startNew();
    choose();
    expect((await deleted()).getAttribute('href')).toBe('/admin/courses/deleted');
    vi.mocked(browserApi.send).mockResolvedValue(full);
    choose();
    await waitFor(() => expect(browserApi.send).toHaveBeenCalled());
    expect(await deleted()).toBeTruthy();
  });
});

describe('a lesson that has an uploaded video', () => {
  const fromMenu = async (entry: string) => {
    await press(E.itemActions('Ladders'));
    await userEvent.click(screen.getByRole('menuitem', { name: entry }));
  };

  it('gets another file, with what that does to people said first', async () => {
    show();
    expect(row('Ladders')).toContain(LIBRARY_COPY.uploaded);
    await fromMenu(U.replace);
    expect(dialog().textContent).toContain(E.startAgain);
    choose();
    await isDone();
    expect(vi.mocked(startUpload).mock.calls[0]?.[0]).toEqual({
      courseId: COURSE_ID,
      itemId: itemId(3),
    });
  });

  it('keeps the newer content when it was changed while the file was sent', async () => {
    vi.mocked(browserApi.complete).mockResolvedValue({ ok: false, code: 'item_changed' });
    show();
    await fromMenu(U.replace);
    choose();
    expect(await screen.findByText(VIDEO_WORDS.item_changed!)).toBeTruthy();
    // That upload is over: the same file goes up once more.
    vi.mocked(browserApi.complete).mockResolvedValue({ ok: true, data: withNew() });
    choose();
    await isDone();
    expect(startUpload).toHaveBeenCalledTimes(2);
  });

  it('is changed without an address, share to watch included', async () => {
    show();
    await fromMenu(E.change);
    const boxes = within(dialog()).getAllByRole('textbox');
    expect(boxes.map((box) => (box as HTMLInputElement).value)).toEqual(['Ladders', '', '90']);
    await press(E.save);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks before removal and explains how to restore the uploaded video', async () => {
    show();
    await fromMenu(E.remove);
    expect(screen.getByRole('alertdialog').textContent).toContain(E.comesBack);
  });
});

describe('videos that are not all sent, on the page', () => {
  const list = () => within(screen.getByRole('region', { name: U.open }));

  it('are not there when there are none', () => {
    show();
    expect(screen.queryByRole('region', { name: U.open })).toBeNull();
  });

  it('say what they are for, also once that is gone', () => {
    show([
      inModule(),
      upload({ uploadId: 'b', fileName: 'b.mp4', itemId: itemId(3) }),
      upload({ uploadId: 'c', fileName: 'c.mp4', itemId: itemId(77) }),
    ]);
    const rows = list()
      .getAllByRole('listitem')
      .map((one) => one.textContent);
    expect(rows[0]).toContain('New lesson in Module 2: Practice');
    expect(rows[1]).toContain('New video for “Ladders”');
    expect(rows[2]).toContain(E.uploadNowhere);
    expect(list().queryByRole('button', { name: `${U.carryOn}: c.mp4` })).toBeNull();
    expect(list().getByRole('button', { name: `${U.cancel}: c.mp4` })).toBeTruthy();
  });

  it('name the button to carry on with only where one is there', () => {
    const gone = upload({ uploadId: 'c', itemId: itemId(77) });
    const checking = inModule({ uploadId: 'd', state: 'completing' });
    show([gone, checking]);
    expect(list().queryByRole('button', { name: new RegExp(U.carryOn) })).toBeNull();
    expect(list().queryByText(U.openHint)).toBeNull();
    cleanup();
    show([gone, inModule()]);
    expect(U.openHint).toContain(U.carryOn);
    expect(list().getByText(U.openHint)).toBeTruthy();
  });

  it('go on with the same file, and with no other', async () => {
    const half = inModule({ receivedParts: [1] });
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [half] } });
    show([half]);
    await userEvent.click(list().getByRole('button', { name: `${U.carryOn}: ladders.mp4` }));
    choose(new File(['another'], 'other.mp4', { type: 'video/mp4' }));
    expect(await screen.findByText(refusalText('other_file'))).toBeTruthy();
    choose();
    await isDone();
    expect(startUpload).not.toHaveBeenCalled();
    expect(browserApi.send).toHaveBeenCalledTimes(1);
    await press(E.done);
    expect(screen.queryByRole('region', { name: U.open })).toBeNull();
    expect(row('ladders')).toContain(LIBRARY_COPY.uploaded);
  });

  it('are gone from the page once canceled while they go on', async () => {
    const half = inModule({ receivedParts: [1] });
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [half] } });
    vi.mocked(browserApi.send).mockImplementation(never);
    show([half]);
    await userEvent.click(list().getByRole('button', { name: `${U.carryOn}: ladders.mp4` }));
    choose();
    await screen.findByRole('progressbar');
    await press(U.cancel);
    const question = within(screen.getByRole('alertdialog'));
    await userEvent.click(question.getByRole('button', { name: U.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('region', { name: U.open })).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  const answerCancel = () =>
    userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: U.cancel }),
    );
  const other = () => inModule({ uploadId: 'another', fileName: 'other.mp4' });

  it('do not lose the one that goes on when the end of another comes late', async () => {
    let end: (answer: Answer<null>) => void = () => undefined;
    vi.mocked(cancelUpload).mockReturnValue(new Promise((resolve) => (end = resolve)));
    vi.mocked(browserApi.send).mockImplementation(never);
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [inModule()] } });
    show([inModule(), other()]);
    await userEvent.click(list().getByRole('button', { name: `${U.cancel}: other.mp4` }));
    await answerCancel();
    await userEvent.click(list().getByRole('button', { name: `${U.carryOn}: ladders.mp4` }));
    choose();
    await screen.findByRole('progressbar');
    end({ ok: true, data: null });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(within(dialog()).getByRole('progressbar')).toBeTruthy();
  });

  it('are not called canceled when they got into the course first', async () => {
    vi.mocked(cancelUpload).mockResolvedValue({ ok: false, code: 'not_found' });
    show([inModule()]);
    await userEvent.click(list().getByRole('button', { name: `${U.cancel}: ladders.mp4` }));
    await answerCancel();
    expect(await screen.findByText(E.finishedFirst)).toBeTruthy();
    expect(screen.queryByText(U.cancelled)).toBeNull();
    expect(screen.queryByRole('region', { name: U.open })).toBeNull();
  });

  it('take back the question whether to cancel once they are done', async () => {
    let finish: (answer: Answer<null>) => void = () => undefined;
    vi.mocked(browserApi.send).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    await startNew();
    choose();
    await screen.findByRole('progressbar');
    await press(U.cancel);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    finish({ ok: true, data: null });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(cancelUpload).not.toHaveBeenCalled();
    await isDone();
  });

  it('can go on again once whoever was checking them must have stopped', async () => {
    const minutesAgo = (count: number) =>
      new Date(Date.now() + 86_400_000 - count * 60_000).toISOString();
    const checking = { state: 'completing' as const, receivedParts: [1, 2] };
    const stalled = inModule({ ...checking, expiresAt: minutesAgo(11) });
    vi.mocked(openUploads).mockResolvedValue({ ok: true, data: { items: [stalled] } });
    vi.mocked(browserApi.read).mockResolvedValue({ ok: true, data: stalled });
    show([stalled, { ...other(), ...checking, expiresAt: minutesAgo(9) }]);
    expect(list().queryByRole('button', { name: `${U.carryOn}: other.mp4` })).toBeNull();
    expect(list().queryByRole('button', { name: `${U.cancel}: other.mp4` })).toBeNull();
    expect(list().getByRole('button', { name: `${U.cancel}: ladders.mp4` })).toBeTruthy();
    await userEvent.click(list().getByRole('button', { name: `${U.carryOn}: ladders.mp4` }));
    choose();
    await isDone();
    expect(browserApi.send).not.toHaveBeenCalled();
  });

  it('are thrown away after a question', async () => {
    show([inModule()]);
    await userEvent.click(list().getByRole('button', { name: `${U.cancel}: ladders.mp4` }));
    const question = within(screen.getByRole('alertdialog'));
    await userEvent.click(question.getByRole('button', { name: U.cancel }));
    await waitFor(() => expect(screen.queryByRole('region', { name: U.open })).toBeNull());
    expect(cancelUpload).toHaveBeenCalledWith(inModule().uploadId);
  });

  it('stay when they could not be thrown away', async () => {
    vi.mocked(cancelUpload).mockResolvedValue({ ok: false, code: 'unreachable' });
    show([inModule()]);
    await userEvent.click(list().getByRole('button', { name: `${U.cancel}: ladders.mp4` }));
    const question = within(screen.getByRole('alertdialog'));
    await userEvent.click(question.getByRole('button', { name: U.cancel }));
    expect(await screen.findByText(U.notCancelled)).toBeTruthy();
    expect(list().getByText('ladders.mp4')).toBeTruthy();
  });
});
