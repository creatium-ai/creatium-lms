import type { PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import PageWriter from '../../PageWriter';

export const id = 'eeeeeeee-0000-4000-8000-000000000000';
export const version = {
  id: 'aaaaaaaa-0000-4000-8000-000000000000',
  authorName: 'Mina',
  writtenAt: new Date(2024, 11, 24, 17, 5).toISOString(),
};
export const older = {
  id: 'bbbbbbbb-0000-4000-8000-000000000000',
  authorName: null,
  writtenAt: new Date(2024, 11, 23, 8, 1).toISOString(),
};
export const doc = (text: string): PageDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
export const page = { id, revision: 3, doc: doc('As written') };
export const versions = { versions: [older, version] };
export const send = vi.fn<typeof fetch>();
export const answer = (data: unknown, status = 200) =>
  send.mockResolvedValueOnce(Response.json(data, { status }));
export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const press = (name: string | RegExp) => fireEvent.click(button(name));
export const entry = () => screen.findByRole('menuitem', { name: 'Version history' });
export const body = () => screen.findByRole('textbox', { name: 'Page' });
export const restore = 'Restore this version';
export const now = /^Now/;

beforeEach(() => {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  vi.stubGlobal('fetch', send.mockReset());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

export async function show(
  isCopy = false,
  pageId: string | null = id,
  initial = page.doc,
  savedPageId?: string,
) {
  if (pageId) {
    answer({ ...page, doc: initial });
  }
  const onWritten = vi.fn();
  const onClose = vi.fn();
  renderInTheme(
    <PageWriter
      title="Climbing"
      pageId={pageId}
      savedPageId={savedPageId}
      isCopy={isCopy}
      onWritten={onWritten}
      onLeave={vi.fn()}
      onClose={onClose}
    />,
  );
  const { editor } = (await body()) as HTMLElement & { editor: Editor };
  const write = () =>
    act(() => {
      editor.commands.setContent('<p>Just typed</p>');
    });
  return { onWritten, onClose, write };
}

export async function open() {
  press('File');
  fireEvent.click(await entry());
}

export async function choose() {
  answer(versions);
  await open();
  await screen.findByText('Mina');
  answer({ doc: doc('Earlier words') });
  press(/Mina/);
  await screen.findByText('Earlier words');
}
