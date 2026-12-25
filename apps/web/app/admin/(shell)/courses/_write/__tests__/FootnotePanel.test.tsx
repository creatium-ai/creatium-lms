import { Editor } from '@tiptap/core';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { EXTENSIONS } from '../extensions';
import { FootnotePanel } from '../FootnotePanel';

let editor: Editor;
afterEach(() => {
  cleanup();
  editor.view.dom.remove();
  editor.destroy();
});

it('keeps focus in the page when navigation selects a footnote', () => {
  editor = new Editor({ extensions: EXTENSIONS, content: '<p>a<sup data-note="note"></sup>b</p>' });
  document.body.append(editor.view.dom);
  editor.commands.setNodeSelection(2);
  editor.view.dom.focus();
  renderInTheme(<FootnotePanel editor={editor} onClose={vi.fn()} />);
  expect(screen.getByDisplayValue('note')).toBeTruthy();
  expect(document.activeElement).toBe(editor.view.dom);
});
