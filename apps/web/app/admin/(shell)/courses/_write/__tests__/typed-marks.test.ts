import { Editor } from '@tiptap/core';
import { afterEach, expect, it } from 'vitest';
import { EXTENSIONS } from '../extensions';

let editor: Editor;
afterEach(() => editor.destroy());

/** Types at the cursor as a browser does: the editor may take the letter, or lets it in. */
function type(text: string): void {
  const { view } = editor;
  for (const letter of text) {
    const { from, to } = view.state.selection;
    if (
      !view.someProp('handleTextInput', (take) => take(view, from, to, letter, () => view.state.tr))
    ) {
      view.dispatch(view.state.tr.insertText(letter, from, to));
    }
  }
}
const firstLine = (start = '') => {
  editor = new Editor({
    extensions: EXTENSIONS,
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  editor.commands.setTextSelection(1);
  type(start);
  return editor.getJSON().content?.[0];
};
const words = [{ type: 'text', text: 'Safety' }];

it.each([
  ['# ', 2],
  ['## ', 2],
  ['### ', 3],
])('"%s" at the start of a line makes a heading', (mark, level) => {
  expect(firstLine(`${mark}Safety`)).toMatchObject({
    type: 'heading',
    attrs: { level },
    content: words,
  });
});

it.each([
  ['- ', 'bulletList'],
  ['1. ', 'orderedList'],
])('"%s" at the start of a line makes a list', (mark, list) => {
  expect(firstLine(`${mark}Safety`)).toMatchObject({
    type: list,
    content: [{ type: 'listItem', content: [{ type: 'paragraph', content: words }] }],
  });
});

it.each(['#Safety', 'Unit # 4', 'Room 1. '])('leaves "%s" as it is', (text) => {
  expect(firstLine(text)).toMatchObject({ type: 'paragraph', content: [{ type: 'text', text }] });
});

/** Presses keys as a browser does. False when the editor leaves them to the browser. */
const press = (key: string, held: KeyboardEventInit): boolean => {
  const event = new KeyboardEvent('keydown', {
    ...{ key, keyCode: key.charCodeAt(0), ctrlKey: true },
    ...held,
  });
  return editor.view.someProp('handleKeyDown', (take) => take(editor.view, event)) === true;
};

it.each([
  ['1', 2],
  ['2', 2],
  ['3', 3],
])('Ctrl+Alt+%s makes a heading, and a line again', (key, level) => {
  firstLine('Safety');
  expect(press(key, { altKey: true })).toBe(true);
  expect(editor.getJSON().content?.[0]).toMatchObject({ type: 'heading', attrs: { level } });
  press(key, { altKey: true });
  expect(editor.getJSON().content?.[0]).toMatchObject({ type: 'paragraph' });
});

it.each([
  ['E', 'center'],
  ['R', 'end'],
  ['J', 'justify'],
])('Ctrl+Shift+%s moves the line, and Ctrl+Shift+L moves it back', (key, align) => {
  firstLine('Safety');
  expect(press(key, { shiftKey: true })).toBe(true);
  expect(editor.getJSON().content?.[0]?.attrs?.align).toBe(align);
  expect(press('L', { shiftKey: true })).toBe(true);
  expect(editor.getJSON().content?.[0]?.attrs?.align).toBeNull();
});
