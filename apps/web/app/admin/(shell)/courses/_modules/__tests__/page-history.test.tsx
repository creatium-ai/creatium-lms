import type { SaveModulesBody } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../../../../test/courses';
import { anItem, moduleId, savedModules, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { saveModulesAction } from '../../_actions/actions';
import {
  body,
  button,
  doc,
  id,
  now,
  open,
  page,
  press,
  restore,
  send,
  version,
  versions,
} from '../../_write/_frame/__tests__/history-setup';
import { CONTENT_COPY as C } from '../content-copy';
import { ContentScreen } from '../ContentScreen';
import { EDITOR_COPY as E } from '../editor-copy';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }));
vi.mock('../../_actions/actions', () => ({
  readModulesAction: vi.fn(),
  saveModulesAction: vi.fn(),
}));
vi.mock('../../_library/pick/actions', () => ({ findItemsAction: vi.fn() }));

const root = '/admin-api/lesson-pages';
const copy = 'cccccccc-0000-4000-8000-000000000000';
const title = 'Climbing';
const lesson = anItem(1, title, { content: { kind: 'page', pageId: id } });
const live = theModules({ modules: [{ id: moduleId(1), title: 'Basics', items: [lesson] }] });
const show = (modules = live) =>
  renderInTheme(
    <ContentScreen
      course={{ id: COURSE_ID, title: 'Outdoors', published: true }}
      owner="writer"
      view={{ kind: 'modules', modules }}
    />,
  );

beforeEach(() => {
  window.sessionStorage.clear();
  push.mockClear();
  vi.mocked(saveModulesAction)
    .mockReset()
    .mockImplementation((_, body) =>
      Promise.resolve({ kind: 'modules', modules: savedModules(body as SaveModulesBody) }),
    );
  let current = { id: copy, revision: 1, doc: doc('Draft words') };
  const put = (url: RequestInfo | URL, init: RequestInit) => {
    if (url === `${root}/${id}`) {
      return Response.json({ error: { code: 'conflict' } }, { status: 409 });
    }
    current = { ...current, revision: 2, doc: JSON.parse(String(init.body)).doc };
    return Response.json({ id: copy, revision: 2 });
  };
  send.mockImplementation(async (url, init) => {
    if (url === root) {
      return Response.json({ id: copy, revision: 1 });
    }
    if (init?.method === 'PUT') {
      return put(url, init);
    }
    if (url === `${root}/${id}`) {
      return Response.json(page);
    }
    if (url === `${root}/${copy}`) {
      return Response.json(current);
    }
    if (url === `${root}/${id}/versions/${version.id}`) {
      return Response.json({ doc: doc('Earlier words') });
    }
    if (String(url).endsWith('/versions')) {
      return Response.json(url === `${root}/${copy}/versions` ? { versions: [] } : versions);
    }
    return Response.json({}, { status: 404 });
  });
});

async function edit() {
  press(E.itemActions(title));
  fireEvent.click(await screen.findByRole('menuitem', { name: E.change }));
  return (await body()) as HTMLElement & { editor: Editor };
}

async function done() {
  press('Done');
  await screen.findByRole('button', { name: E.itemActions(title) });
}

async function write() {
  const view = show();
  const { editor } = await edit();
  act(() => {
    editor.commands.setContent('<p>Draft words</p>');
  });
  await done();
  expect(send).toHaveBeenLastCalledWith(root, expect.objectContaining({ method: 'POST' }));
  return view;
}

async function history() {
  await edit();
  await open();
  await screen.findByText(/Mina|No earlier versions/);
  return send.mock.calls.filter(([url]) => String(url).endsWith('/versions')).at(-1)?.[0];
}

it('reopens the saved history after Done and shows the draft under Now', async () => {
  await write();
  expect(await history()).toBe(`${root}/${id}/versions`);
  expect(button(now).getAttribute('aria-current')).toBe('true');
  expect(screen.getByText('Draft words')).toBeTruthy();
  press('Last saved with the course');
  expect(screen.getByText('As written')).toBeTruthy();
  press(now);
  expect(screen.getByText('Draft words')).toBeTruthy();
});

it('restores a saved version into the existing draft and keeps its previous words', async () => {
  await write();
  await history();
  press(/Mina/);
  await waitFor(() => expect(send.mock.lastCall?.[0]).toBe(`${root}/${id}/versions/${version.id}`));
  await screen.findByText('Earlier words');
  press(restore);
  expect((await body()).textContent).toBe('Earlier words');
  await done();
  expect(send).toHaveBeenCalledWith(
    `${root}/${copy}`,
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ revision: 1, doc: doc('Earlier words'), keepPrevious: true }),
    }),
  );
  expect(send.mock.calls.some(([url]) => String(url).endsWith('/restore'))).toBe(false);
});

it('keeps the history through a reload and switches it when the course is saved', async () => {
  (await write()).unmount();
  const view = show();
  await screen.findByText(C.restored);
  const before = await history();
  press('Back to editing');
  await body();
  await done();
  press(C.save);
  await waitFor(() => expect(push).toHaveBeenCalled());
  const sent = vi.mocked(saveModulesAction).mock.calls[0]?.[1] as SaveModulesBody;
  expect(sent.modules[0]?.items[0]).toEqual({
    id: lesson.id,
    title,
    description: null,
    content: { kind: 'page', pageId: copy },
  });
  view.unmount();
  show(savedModules(sent));
  expect([before, await history()]).toEqual([`${root}/${id}/versions`, `${root}/${copy}/versions`]);
  await screen.findByText(/No earlier versions/);
});
