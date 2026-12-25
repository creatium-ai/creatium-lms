import type { SaveModulesBody } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { savedModules, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { saveModulesAction } from '../../_actions/actions';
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

/** The course, with the writing screen open for a new lesson in its first module. */
async function openWriter() {
  const modules = theModules();
  const screenOf = renderInTheme(
    <ContentScreen
      course={{ id: COURSE_ID, title: 'Price talk', published: true }}
      owner={OWNER}
      view={{ kind: 'modules', modules }}
    />,
  );
  await press(E.addItemTo(modules.modules[0]?.title ?? ''));
  await userEvent.click(screen.getByRole('tab', { name: E.fromNew }));
  await press(new RegExp(W.write));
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
  await press(C.save);
  const [, body] = vi.mocked(saveModulesAction).mock.calls[0] ?? [];
  expect((body as SaveModulesBody).modules[0]?.items.at(-1)).toMatchObject({
    title: 'Before the call',
    content: { kind: 'page', pageId: PAGE },
  });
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
