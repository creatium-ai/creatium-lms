import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { TEMPLATES } from '../templates';

it.each(TEMPLATES)('$name is a page the server takes, and the editor keeps', ({ doc }) => {
  expect(PageDocInput.parse(doc)).toEqual(doc);
  const editor = new Editor({ extensions: EXTENSIONS, content: doc });
  expect(cleanDoc(editor.getJSON())).toEqual(doc);
  editor.destroy();
});
