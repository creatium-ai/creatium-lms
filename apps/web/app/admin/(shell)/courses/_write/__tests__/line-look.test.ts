import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { indentLines } from '../line-look';

let editor: Editor;
const open = (...content: object[]) => {
  editor = new Editor({ extensions: EXTENSIONS, content: { type: 'doc', content } });
};
afterEach(() => editor.destroy());
const line = (text: string, indent = 0) => ({
  type: 'paragraph',
  ...(indent && { attrs: { indent } }),
  content: [{ type: 'text', text }],
});
const dot = (text: string, ...nested: object[]) => ({
  type: 'listItem',
  content: [line(text), ...nested],
});
const dots = (...content: object[]) => ({ type: 'bulletList', content });
const task = (checked: boolean, text: string, ...nested: object[]) => ({
  type: 'taskItem',
  attrs: { checked },
  content: [line(text), ...nested],
});
const tasks = (...content: object[]) => ({ type: 'taskList', content });
function cursor(word: string) {
  editor.state.doc.descendants((node, pos) => {
    if (node.text === word) {
      editor.commands.setTextSelection(pos);
    }
  });
}
const kept = () => cleanDoc(editor.getJSON()).content;

describe('indent on the selected lines', () => {
  it('steps each line independently, clamps both ends and undoes together', () => {
    const heading = { type: 'heading', attrs: { level: 2 }, content: line('H').content };
    const start = [line('A', 1), line('B', 3), line('C', 4), heading];
    open(...start);
    editor.commands.selectAll();
    indentLines(editor, 1);
    expect(kept()).toEqual([
      line('A', 2),
      line('B', 4),
      line('C', 4),
      { ...heading, attrs: { level: 2, indent: 1 } },
    ]);
    editor.commands.undo();
    expect(kept()).toEqual(start);
    editor.commands.selectAll();
    indentLines(editor, -1);
    expect(kept()).toEqual([line('A'), line('B', 2), line('C', 3), heading]);
  });
  it.each(['toggleBulletList', 'toggleOrderedList', 'toggleTaskList'] as const)(
    'removes the paragraph indent on %s',
    (command) => {
      open(line('A', 2));
      editor.commands[command]();
      expect(editor.getHTML()).not.toContain('data-indent');
      expect(JSON.stringify(kept())).not.toContain('indent');
      editor.commands.undo();
      expect(kept()).toEqual([line('A', 2)]);
    },
  );
});

describe('a list inside a checklist', () => {
  const checks = (...inside: object[]) => tasks(task(false, 'A'), task(true, 'B', ...inside));
  it.each(['button', 'Tab'])('moves the inner dot with %s and keeps the outer tick', (how) => {
    const start = checks(dots(dot('x'), dot('y')));
    open(start);
    cursor('y');
    if (how === 'button') {
      indentLines(editor, 1);
    } else {
      editor.commands.keyboardShortcut('Tab');
    }
    expect(kept()).toEqual([checks(dots(dot('x', dots(dot('y')))))]);
    if (how === 'button') {
      indentLines(editor, -1);
    } else {
      editor.commands.keyboardShortcut('Shift-Tab');
    }
    expect(kept()).toEqual([start]);
  });
  it('does not move the parent if the first dot cannot go deeper', () => {
    const start = checks(dots(dot('x')));
    open(start);
    cursor('x');
    editor.commands.keyboardShortcut('Tab');
    expect(kept()).toEqual([start]);
  });
  it('lifts the inner dot to a line without unchecking its parent', () => {
    open(checks(dots(dot('x'), dot('y'))));
    cursor('y');
    indentLines(editor, -1);
    expect(kept()).toEqual([checks(dots(dot('x')), line('y'))]);
  });
});
