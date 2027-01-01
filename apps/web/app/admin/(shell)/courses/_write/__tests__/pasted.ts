import { PageDocInput, type PageBlock } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { expect } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { pasteHtml } from '../paste-html';

const nothing = () => undefined;
const told = { source: nothing, pictures: nothing, tables: nothing };

/** What is kept of something that was pasted, by the real editor. */
export function pasted(html: string): PageBlock[] {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [...EXTENSIONS, pasteHtml(told)],
  });
  // A paste, not "content": the editor treats white space in the two in different ways.
  editor.view.pasteHTML(html, new Event('paste') as ClipboardEvent);
  const doc = cleanDoc(editor.getJSON());
  editor.destroy();
  // Whatever comes out is something the API takes.
  expect(PageDocInput.parse(doc)).toEqual(doc);
  return doc.content;
}

export const words = (text: string, ...marks: object[]) => ({
  type: 'text',
  text,
  ...(marks.length > 0 ? { marks } : {}),
});
export const line = (...content: object[]) => ({ type: 'paragraph', content });
export const item = (...content: object[]) => ({ type: 'listItem', content });
export const bold = { type: 'bold' };
export const italic = { type: 'italic' };
export const color = (value: string) => ({ type: 'color', attrs: { color: value } });
export const highlight = (value: string) => ({ type: 'highlight', attrs: { color: value } });
export const size = (value: string) => ({ type: 'size', attrs: { size: value } });
export const link = (href: string) => ({ type: 'link', attrs: { href } });
export const heading = (level: number, ...content: object[]) => ({
  type: 'heading',
  attrs: { level },
  content,
});
