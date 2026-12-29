import { PageDocInput } from '@open-lms/contracts';
import { Editor } from '@tiptap/core';
import { expect, it } from 'vitest';
import { cleanDoc } from '../clean-doc';
import { EXTENSIONS } from '../extensions';
import { glossary, TEMPLATES } from '../templates';

it.each(TEMPLATES)('$name is a page the server takes, and the editor keeps', ({ doc }) => {
  expect(PageDocInput.parse(doc)).toEqual(doc);
  const editor = new Editor({ extensions: EXTENSIONS, content: doc });
  expect(cleanDoc(editor.getJSON())).toEqual(doc);
  editor.destroy();
});

it('keeps terms, punctuation and definitions together through an editor round trip', () => {
  const doc = glossary([
    { term: 'Élan', definition: 'Energy' },
    { term: '3D', definition: 'Three dimensions' },
    { term: 'éclair', definition: 'A pastry' },
  ]);
  expect(PageDocInput.parse(doc)).toEqual(doc);
  const editor = new Editor({ extensions: EXTENSIONS, content: doc });
  expect(cleanDoc(editor.getJSON())).toEqual(doc);
  expect(editor.getText().split('\n').filter(Boolean)).toEqual([
    '#',
    '3D: Three dimensions',
    'É',
    'éclair: A pastry',
    'Élan: Energy',
  ]);
  editor.destroy();
});
