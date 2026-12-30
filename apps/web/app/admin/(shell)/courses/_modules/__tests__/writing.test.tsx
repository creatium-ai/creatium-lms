import type { SaveModulesBody } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { savedModules, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { saveModulesAction } from '../../_actions/actions';
import { lookAt } from '../../_package/look';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import { ONLY_SCORM } from '../../_package/refusals';
import { sendPackage } from '../../_package/send';
import { WRITE_COPY as W } from '../../_write/write-copy';
import { CONTENT_COPY as C } from '../content-copy';
import { ContentScreen } from '../ContentScreen';
import { EDITOR_COPY as E } from '../editor-copy';
import { readKeptEdit } from '../kept-edit';

const PAGE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const OWNER = 'the person writing';
const calls = vi.hoisted(() => ({ read: vi.fn(), add: vi.fn(), save: vi.fn() }));
vi.mock('../../_write/pages-client', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_write/pages-client')),
  PAGE_CALLS: calls,
}));
vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));
vi.mock('../../_library/pick/actions', () => ({
  findItemsAction: () => Promise.resolve({ kind: 'found', items: [], next: null }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('../../_actions/actions', () => ({
  readModulesAction: vi.fn(),
  saveModulesAction: vi.fn(),
}));

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

/** Waits for it: the course stays hidden a moment longer than the writing screen is there. */
const lessonMenu = () => screen.findByRole('button', { name: E.itemActions('Before the call') });

/** The course, with the writing screen open for a new lesson in its first module. */
async function openWriter(published = true) {
  const modules = theModules();
  const screenOf = renderInTheme(
    <ContentScreen
      course={{ id: COURSE_ID, title: 'Price talk', published }}
      owner={OWNER}
      view={{ kind: 'modules', modules }}
    />,
  );
  await press(E.addItemTo(modules.modules[0]?.title ?? ''));
  await press(/^Page/);
  const writer = await screen.findByRole('dialog', { name: W.screen });
  await within(writer).findByRole('textbox', { name: W.body });
  return screenOf;
}

// The editor comes in when it is first asked for, which takes a busy computer a while.
beforeAll(() => import('../../_write/PageWriter'), 60_000);
beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  // The editor asks where its words are on the screen, and this page has no layout.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  calls.add.mockResolvedValue({ ok: true, data: { id: PAGE, revision: 1 } });
  vi.mocked(saveModulesAction).mockImplementation((_, body) =>
    Promise.resolve({ kind: 'modules', modules: savedModules(body as SaveModulesBody) }),
  );
});
afterEach(cleanup);

it('saves a lesson that is written in a course with its page', async () => {
  await openWriter();
  await userEvent.type(screen.getByRole('textbox', { name: W.title }), 'Before the call');
  await press(W.done);
  await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
  await userEvent.click(await screen.findByRole('button', { name: C.save }));
  const [, body] = vi.mocked(saveModulesAction).mock.calls[0] ?? [];
  expect((body as SaveModulesBody).modules[0]?.items.at(-1)).toMatchObject({
    title: 'Before the call',
    content: { kind: 'page', pageId: PAGE },
  });
});

describe('a page of a course that is a draft', () => {
  const lastSent = (call = -1) => {
    const [, body] = vi.mocked(saveModulesAction).mock.calls.at(call) ?? [];
    return (body as SaveModulesBody).modules[0]?.items.at(-1);
  };
  const write = async () => {
    await openWriter(false);
    await userEvent.type(screen.getByRole('textbox', { name: W.title }), 'Before the call');
    await press(W.done);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
    await lessonMenu();
  };

  it('is saved with its course by "Done", and with nothing left to save', async () => {
    await write();
    expect(saveModulesAction).toHaveBeenCalledOnce();
    const content = { kind: 'page', pageId: PAGE };
    expect(lastSent()).toMatchObject({ title: 'Before the call', content });
    await waitFor(() => expect(readKeptEdit(OWNER, COURSE_ID)).toBeNull());
    const menu = screen.getByRole('button', { name: E.itemActions('Before the call') });
    await waitFor(() => expect(document.activeElement).toBe(menu));
  });

  it('takes no other title while it is saved', async () => {
    let save = () => {};
    vi.mocked(saveModulesAction).mockImplementation(async (_, body) => {
      await new Promise<void>((resolve) => (save = resolve));
      return { kind: 'modules', modules: savedModules(body as SaveModulesBody) };
    });
    await openWriter(false);
    const title = screen.getByRole<HTMLTextAreaElement>('textbox', { name: W.title });
    await userEvent.type(title, 'Before the call');
    await press(W.done);
    await waitFor(() => expect(saveModulesAction).toHaveBeenCalledOnce());
    await userEvent.type(title, ' and after');
    expect(title.value).toBe('Before the call');
    save();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
    expect(await lessonMenu()).toBeTruthy();
  });

  it('stays in the list with the reason when the course could not be saved', async () => {
    vi.mocked(saveModulesAction).mockResolvedValue({ kind: 'unreachable' });
    await write();
    expect(screen.getByRole('button', { name: E.itemActions('Before the call') })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
    expect(readKeptEdit(OWNER, COURSE_ID)?.draft[0]?.items.at(-1)?.title).toBe('Before the call');
    // It is over a list that can be long.
    expect(document.activeElement).toBe(screen.getByRole('alert'));
  });

  it('takes no other words while it is saved, as it may be called after them', async () => {
    let save = () => {};
    vi.mocked(saveModulesAction).mockImplementation(async (_, body) => {
      await new Promise<void>((resolve) => (save = resolve));
      return { kind: 'modules', modules: savedModules(body as SaveModulesBody) };
    });
    await openWriter(false);
    const words = screen.getByRole('textbox', { name: W.body });
    await userEvent.type(screen.getByRole('textbox', { name: W.title }), 'Before the call');
    expect(words.getAttribute('contenteditable')).toBe('true');
    await press(W.done);
    await waitFor(() => expect(saveModulesAction).toHaveBeenCalledOnce());
    expect(words.getAttribute('contenteditable')).toBe('false');
    save();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
  });

  it('is saved under a name that can be stored when a tab was pasted into it', async () => {
    await openWriter(false);
    await userEvent.click(screen.getByRole('textbox', { name: W.title }));
    await userEvent.paste('Unit 1\tSafety');
    await press(W.done);
    await waitFor(() => expect(saveModulesAction).toHaveBeenCalledOnce());
    expect(lastSent()).toMatchObject({ title: 'Unit 1 Safety' });
  });

  it('says that "Done" saves the course, until the course has the page', async () => {
    await openWriter(false);
    const writer = within(screen.getByRole('dialog', { name: W.screen }));
    await press(W.plus);
    await userEvent.click(screen.getByRole('option', { name: W.line }));
    await waitFor(() => expect(writer.getByText('“Done” saves the whole course')).toBeTruthy(), {
      timeout: 5000,
    });
  });

  it('saves nothing else once the course has the page', async () => {
    calls.read.mockResolvedValue({
      ok: true,
      data: { id: PAGE, revision: 1, doc: { type: 'doc', content: [] } },
    });
    await write();
    await waitFor(() => expect(readKeptEdit(OWNER, COURSE_ID)).toBeNull());
    await press(E.newModule);
    await press(E.itemActions('Before the call'));
    await userEvent.click(await screen.findByRole('menuitem', { name: E.change }));
    await screen.findByRole('textbox', { name: W.body });
    await press(W.done);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
    expect(saveModulesAction).toHaveBeenCalledOnce();
  });

  it('is not saved by itself in a course that learners have', async () => {
    await openWriter();
    await userEvent.type(screen.getByRole('textbox', { name: W.title }), 'Before the call');
    await press(W.done);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: W.screen })).toBeNull());
    expect(saveModulesAction).not.toHaveBeenCalled();
  });
});

it('never calls a page saved that the course does not have yet', async () => {
  await openWriter();
  const writer = within(screen.getByRole('dialog', { name: W.screen }));
  await press(W.plus);
  await userEvent.click(screen.getByRole('option', { name: W.line }));
  await waitFor(() => expect(writer.getByText('Kept when you save the course')).toBeTruthy(), {
    timeout: 5000,
  });
  expect(writer.queryByText('Saved')).toBeNull();
});

it('keeps the first words of a lesson when the course is left right after them', async () => {
  const { unmount } = await openWriter();
  await press(W.plus);
  await userEvent.click(screen.getByRole('option', { name: W.line }));
  unmount();
  await waitFor(() => {
    const items = readKeptEdit(OWNER, COURSE_ID)?.draft[0]?.items;
    expect(items?.at(-1)?.content).toEqual({ kind: 'page', pageId: PAGE });
  });
});

describe('a package in a page', () => {
  const added = {
    id: 'package-1',
    courseId: COURSE_ID,
    version: 1,
    scormVersion: '1.2',
    title: 'Pricing game',
    fileCount: 3,
    totalBytes: 1000,
    warnings: [],
    createdAt: '2026-12-25T10:00:00.000Z',
  } as const;
  const file = new File(['zip'], 'game.zip', { type: 'application/zip' });
  const choose = async () => {
    await press(W.plus);
    await userEvent.click(screen.getByRole('option', { name: W.package }));
    const dialog = await screen.findByRole('dialog', { name: W.package });
    const input = dialog.querySelector('input[type="file"]');
    await userEvent.upload(input as HTMLInputElement, file);
    return dialog;
  };
  /** The upload is answered with the course as it was saved, and the package in its last lesson. */
  const stores = () =>
    vi.mocked(sendPackage).mockImplementation(({ place }) => {
      const body = vi.mocked(saveModulesAction).mock.calls[0]?.[1] as SaveModulesBody;
      const course = savedModules(body);
      const items = course.modules[0]?.items ?? [];
      const last = items.at(-1);
      expect(place).toEqual({ kind: 'item', id: last?.id });
      if (last) {
        last.content = { kind: 'scorm', pageId: PAGE };
      }
      return Promise.resolve({
        ok: true,
        added: { ...added, warnings: [] },
        stored: { itemId: last?.id ?? '', course },
      });
    });
  const lastSent = () => {
    const [, body] = vi.mocked(saveModulesAction).mock.calls.at(-1) ?? [];
    return (body as SaveModulesBody).modules[0]?.items.at(-1);
  };

  it('is uploaded to the lesson that is written, and says where it plays', async () => {
    vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
    stores();
    calls.save.mockResolvedValue({ ok: true, data: { id: PAGE, revision: 2 } });
    await openWriter();
    await userEvent.type(screen.getByRole('textbox', { name: W.title }), 'Before the call');
    const dialog = await choose();
    await within(dialog).findByText(P.doneTitle);
    expect(lastSent()).toMatchObject({ content: { kind: 'page', pageId: PAGE } });
    await userEvent.click(within(dialog).getByRole('button', { name: E.done }));
    expect(await screen.findByText(W.packageHere)).toBeTruthy();
    await press(W.plus);
    expect(screen.queryByRole('option', { name: W.package })).toBeNull();
    await press(W.plus);
    await press(W.done);
    await waitFor(() => expect(calls.save).toHaveBeenCalled());
    expect(calls.save.mock.calls.at(-1)?.[1].content).toContainEqual({ type: 'package' });
  });

  it('leaves the words as they are when it is not one that plays here', async () => {
    vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'cmi5' });
    await openWriter();
    const dialog = await choose();
    expect(await within(dialog).findByText(ONLY_SCORM)).toBeTruthy();
    expect(sendPackage).not.toHaveBeenCalled();
    expect(saveModulesAction).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: E.cancel }));
    expect(screen.queryByText(W.packageHere)).toBeNull();
  });
});
