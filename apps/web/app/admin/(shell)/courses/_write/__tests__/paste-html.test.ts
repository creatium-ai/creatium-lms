import { Editor } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noLayout } from '../../../../../../test/words-editor';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { keepAsText, pasteAsText, pasteHtml } from '../paste-html';
import { bold, heading, line, words } from './pasted';

const SOURCE = '<h2>Rules</h2>\n<p>Be <b>kind</b></p>';
const SHOWN = [heading(2, words('Rules')), line(words('Be '), words('kind', bold))];
const LETTERS = [line(words('<h2>Rules</h2>')), line(words('<p>Be <b>kind</b></p>'))];

const told = { source: vi.fn(), pictures: vi.fn(), tables: vi.fn() };
let editor: Editor;

function open(content = '') {
  editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: [...EXTENSIONS, pasteHtml(told)],
    content,
  });
  editor.commands.focus('end');
  return editor;
}
const kept = () => cleanDoc(editor.getJSON()).content;

/** As a browser sends it. */
function paste(data: Record<string, string>): void {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: {
      files: [],
      items: [],
      types: Object.keys(data),
      getData: (t: string) => data[t] ?? '',
    },
  });
  editor.view.dom.dispatchEvent(event);
}

beforeEach(noLayout);
afterEach(() => {
  editor.destroy();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe('code of a page on the clipboard', () => {
  it('becomes the page, and says so', () => {
    open();
    paste({ 'text/plain': SOURCE });
    expect(kept()).toEqual(SHOWN);
    expect(told.source).toHaveBeenLastCalledWith(SOURCE);
  });

  it('is put back as its letters, with what was there before', () => {
    open('<p>Before</p>');
    editor.commands.insertContent(' it');
    paste({ 'text/plain': '<p><i>New</i></p>' });
    expect(JSON.stringify(kept())).toContain('italic');
    keepAsText(editor, '<p><i>New</i></p>');
    expect(kept()).toEqual([line(words('Before it<p><i>New</i></p>'))]);
    expect(told.source).toHaveBeenLastCalledWith(null);
  });

  it('puts a first line in the middle where it was, also on an empty page', () => {
    open();
    paste({ 'text/plain': '<p style="text-align:center">Notice</p>' });
    expect(kept()).toEqual([{ ...line(words('Notice')), attrs: { align: 'center' } }]);
  });

  it('can no longer be taken back after another change', () => {
    open();
    paste({ 'text/plain': SOURCE });
    editor.commands.insertContent('More');
    expect(told.source).toHaveBeenLastCalledWith(null);
  });

  it('is found behind the colors of an editor for code', () => {
    open();
    const colored = `<meta charset='utf-8'><div style="color:#ccc;font-family:Consolas;white-space:pre;"><div><span style="color:#569cd6">&lt;h2&gt;</span>Rules<span>&lt;/h2&gt;</span></div><div>&lt;p&gt;Be &lt;b&gt;kind&lt;/b&gt;&lt;/p&gt;</div></div>`;
    paste({ 'text/plain': SOURCE, 'text/html': colored });
    expect(kept()).toEqual(SHOWN);
    expect(told.source).toHaveBeenLastCalledWith(SOURCE);
  });

  it('is not looked for in an article that shows some', () => {
    open();
    const article = '<h2>Bold</h2><p>Write <code>&lt;b&gt;so&lt;/b&gt;</code></p>';
    paste({ 'text/plain': 'Bold\n\nWrite <b>so</b>', 'text/html': article });
    expect(kept()).toEqual([
      heading(2, words('Bold')),
      line(words('Write '), words('<b>so</b>', { type: 'code' })),
    ]);
    expect(told.source).toHaveBeenLastCalledWith(null);
  });

  it('runs nothing and brings nothing of other sites', () => {
    open();
    paste({
      'text/plain':
        '<p onclick="alert(1)">Safe <a href="javascript:alert(1)">words</a></p><script>alert(1)</script><img src="https://evil.test/a.png" width="90">',
    });
    expect(kept()).toEqual([line(words('Safe words'))]);
    expect(told.pictures).toHaveBeenLastCalledWith(true);
  });
});

describe('what stays text', () => {
  it('is every other text', () => {
    open();
    paste({ 'text/plain': 'if a < b, use the <b> tag' });
    expect(kept()).toEqual([line(words('if a < b, use the <b> tag'))]);
    expect(told.source).toHaveBeenLastCalledWith(null);
  });

  it('is the code of a video, which shows nothing here', () => {
    const code = '<iframe src="https://videos.example.test/embed/1"></iframe>';
    open('<p>Watch this</p>');
    editor.commands.selectAll();
    paste({ 'text/plain': code });
    expect(kept()).toEqual([line(words(code))]);
    expect(told.source).toHaveBeenLastCalledWith(null);
  });

  it('is code pasted into code', () => {
    open('<p><code>see</code></p>');
    paste({ 'text/plain': '<b>x</b>' });
    expect(kept()).toEqual([line(words('see<b>x</b>', { type: 'code' }))]);
  });

  it('is what is asked for as plain text', () => {
    open();
    pasteAsText(editor.view, SOURCE, new Event('paste') as ClipboardEvent);
    expect(kept()).toEqual(LETTERS);
  });

  it('is what is pasted with Shift', () => {
    open();
    const keys = { key: 'V', keyCode: 86, ctrlKey: true, shiftKey: true, bubbles: true };
    editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', keys));
    paste({ 'text/plain': SOURCE, 'text/html': '<h2>Rules</h2>' });
    expect(kept()).toEqual(LETTERS);
  });
});
