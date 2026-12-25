import { Editor } from '@tiptap/core';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { EXTENSIONS } from '../extensions';
import { MathPanel } from '../MathPanel';
import { WRITE_COPY as C } from '../write-copy';

let editor: Editor;
afterEach(() => {
  cleanup();
  editor.view.dom.remove();
  editor.destroy();
});

it('keeps focus in the page when navigation selects an equation', () => {
  editor = new Editor({ extensions: EXTENSIONS, content: '<p>a<span data-tex="x"></span>b</p>' });
  document.body.append(editor.view.dom);
  editor.commands.setNodeSelection(2);
  editor.view.dom.focus();
  renderInTheme(<MathPanel editor={editor} onClose={vi.fn()} />);
  expect(screen.getByDisplayValue('x')).toBeTruthy();
  expect(document.activeElement).toBe(editor.view.dom);
});

it('opens a new equation for typing without replacing the selected block', async () => {
  editor = new Editor({ extensions: EXTENSIONS, content: '<hr><p>Below</p>' });
  editor.commands.setNodeSelection(0);
  renderInTheme(<MathPanel editor={editor} onClose={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: C.mathTyped });
  expect(document.activeElement).toBe(input);
  await userEvent.type(input, 'x');
  await userEvent.click(screen.getByRole('button', { name: C.add }));
  expect(editor.getJSON().content).toMatchObject([
    { type: 'horizontalRule' },
    { type: 'paragraph', content: [{ type: 'math', attrs: { tex: 'x' } }] },
    { type: 'paragraph', content: [{ text: 'Below' }] },
  ]);
});
