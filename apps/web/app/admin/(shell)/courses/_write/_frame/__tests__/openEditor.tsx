import type { Editor } from '@tiptap/core';
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import PageWriter from '../../PageWriter';
import { PAGE_CALLS } from '../../pages-client';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export const button = (name: string) => screen.getByRole('button', { name });

export async function openEditor(fine = false) {
  const saved = { ok: true as const, data: { id: 'sample', revision: 1 } };
  vi.spyOn(PAGE_CALLS, 'add').mockResolvedValue(saved);
  vi.spyOn(PAGE_CALLS, 'save').mockResolvedValue(saved);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: fine && query === '(pointer: fine)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect(150, 200, 100, 20);
  document.elementFromPoint = () => null;
  const { unmount } = renderInTheme(
    <PageWriter
      pageId={null}
      title="Sample"
      onWritten={vi.fn()}
      onClose={vi.fn()}
      onLeave={vi.fn()}
    />,
  );
  const body = await screen.findByRole('textbox', { name: 'Page' });
  const { editor } = body as HTMLElement & { editor: Editor };
  const select = (from: number, to = from) => {
    act(() => {
      editor.commands.setTextSelection({ from, to });
    });
  };
  act(() => {
    editor.commands.setContent('<p><strong>One</strong> <em>two</em> six</p>');
    editor.view.focus();
  });
  select(2);
  return { body, editor, select, unmount };
}
