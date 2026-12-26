import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { find, findNext, foundIn, replaceAll, replaceNow } from '../find';
import { insertSign } from '../SymbolPanel';
import { countWords } from '../word-count';

let editor: Editor;
const open = (html: string) => {
  editor = new Editor({ extensions: EXTENSIONS, content: html });
};
afterEach(() => editor.destroy());
const look = (text: string, isExact = false) => find(editor, { text, isExact });
const words = () => editor.state.doc.textBetween(0, editor.state.doc.content.size, '|', '~');

describe('finding words', () => {
  it('finds them in every part, also where only some of a word is bold', () => {
    open(
      '<p>Price, <b>pri</b>ce</p><ul><li><p>PRICE</p></li></ul><table><tr><td>price</td></tr></table>',
    );
    look('price');
    expect(foundIn(editor)).toMatchObject({ at: 0, found: { length: 4 } });
    look('price', true);
    expect(foundIn(editor).found).toHaveLength(2);
    look('a+(b');
    expect(foundIn(editor).found).toEqual([]);
  });

  it('goes around, and marks them only while they are looked for', () => {
    open('<p>one one</p>');
    look('one');
    expect(editor.view.dom.querySelectorAll('.is-found')).toHaveLength(2);
    findNext(editor, -1);
    expect(foundIn(editor).at).toBe(1);
    findNext(editor, 1);
    expect(foundIn(editor).at).toBe(0);
    look('');
    expect(editor.view.dom.querySelector('.is-found')).toBeNull();
  });

  it('finds text across non-breaking spaces and clears old replacement counts', () => {
    open('<p>two&nbsp;words and two words</p>');
    look('two words');
    expect(replaceAll(editor, 'two words!')).toBe(2);
    expect(foundIn(editor).replaced).toBe(2);
    findNext(editor, 1);
    expect(foundIn(editor).replaced).toBeUndefined();
    replaceAll(editor, 'two words?');
    look('two words', true);
    expect(foundIn(editor).replaced).toBeUndefined();
  });

  it('puts other words in one place after the other, in the same look', () => {
    open('<p>cat <b>cat</b> cat</p>');
    look('cat');
    replaceNow(editor, 'cats');
    expect(words()).toBe('cats cat cat');
    replaceNow(editor, 'dog');
    expect(words()).toBe('cats dog cat');
    expect(cleanDoc(editor.getJSON()).content[0]).toMatchObject({
      content: [{ text: 'cats ' }, { text: 'dog', marks: [{ type: 'bold' }] }, { text: ' cat' }],
    });
  });

  it('puts them in every place at once, and one step back undoes it', () => {
    open('<p>a b a</p><p>a<br>c</p>');
    look('a');
    expect(replaceAll(editor, 'aa')).toBe(3);
    expect(words()).toBe('aa b aa|aa~c');
    editor.commands.undo();
    expect(foundIn(editor).replaced).toBeUndefined();
    expect(words()).toBe('a b a|a~c');
    look('a');
    replaceAll(editor, '');
    expect(words()).toBe(' b |~c');
  });
});

it('puts consecutive symbols after a selected divider without replacing the next paragraph', () => {
  open('<hr><p>Next</p>');
  editor.commands.setNodeSelection(0);
  expect(insertSign(editor, '€')).toBe(true);
  expect(insertSign(editor, '±')).toBe(true);
  expect(editor.getJSON().content?.map(({ type }) => type)).toEqual([
    'horizontalRule',
    'paragraph',
    'paragraph',
  ]);
  expect(editor.state.doc.child(1).textContent).toBe('€±');
  expect(editor.state.doc.child(2).textContent).toBe('Next');
});

it('keeps a selected table intact and inserts a sign in text', () => {
  open('<table><tr><td>First</td><td>Second</td></tr></table>');
  editor.commands.setNodeSelection(0);
  const before = editor.getJSON();
  expect(insertSign(editor, '€')).toBe(false);
  expect(editor.getJSON()).toEqual(before);
  editor.commands.setTextSelection(4);
  expect(insertSign(editor, '€')).toBe(true);
  expect(words()).toContain('€First');
});

it('counts words, also in a language that has no room between them', () => {
  open('');
  expect(countWords('')).toBe(0);
  expect(countWords("Don't wait - call  now, twice.")).toBe(5);
  expect(countWords('你好世界')).toBeGreaterThan(1);
});
