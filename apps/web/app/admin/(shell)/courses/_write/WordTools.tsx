'use client';

import { WORD_FONTS, WORD_SIZES } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import { Tool } from './Tool';
import * as S from './tool-styles';
import { WRITE_COPY as C } from './write-copy';

const NAMES = ['strike', 'superscript', 'subscript', 'code'] as const;
const SIZE_NAMES = { small: C.small, large: C.large, huge: C.huge } as const;
const MARKS = [
  'bold',
  'italic',
  'underline',
  ...NAMES,
  'color',
  'highlight',
  'font',
  'size',
] as const;

const read = ({ editor }: { editor: Editor }) => ({
  on: NAMES.filter((name) => editor.isActive(name)),
  size: String(editor.getAttributes('size').size ?? ''),
});

/** Takes every look away, and leaves the words and where they lead to. */
export function plain(editor: Editor): void {
  MARKS.reduce((go, name) => go.unsetMark(name), editor.chain().focus()).run();
}

const FONT_NAMES = { sans: 'Sans', serif: 'Serif', mono: 'Mono' } as const;

export function FontChoice({ editor }: { editor: Editor }): JSX.Element {
  const font = useEditorState({
    editor,
    selector: () => String(editor.getAttributes('font').name ?? ''),
  });
  const choose = (name: string) => {
    const go = editor.chain().focus();
    (name === '' ? go.unsetMark('font') : go.setMark('font', { name })).run();
  };
  return (
    <S.Style aria-label="Font" value={font} onChange={({ target }) => choose(target.value)}>
      <option value="">Default</option>
      {WORD_FONTS.map((one) => (
        <option key={one} value={one}>
          {FONT_NAMES[one]}
        </option>
      ))}
    </S.Style>
  );
}

export function SizeChoice({ editor, size }: { editor: Editor; size: string }): JSX.Element {
  const choose = (chosen: string) => {
    const go = editor.chain().focus();
    (chosen === '' ? go.unsetMark('size') : go.setMark('size', { size: chosen })).run();
  };
  return (
    <S.Style aria-label={C.wordSize} value={size} onChange={({ target }) => choose(target.value)}>
      <option value="">{C.normal}</option>
      {WORD_SIZES.map((one) => (
        <option key={one} value={one}>
          {SIZE_NAMES[one]}
        </option>
      ))}
    </S.Style>
  );
}

/** What words can have that is not used every day. */
export function MoreWordTools({ editor }: { editor: Editor }): JSX.Element {
  const { on, size } = useEditorState({ editor, selector: read });
  return (
    <>
      <SizeChoice editor={editor} size={size} />
      {NAMES.map((name) => (
        <Tool
          key={name}
          name={name}
          isOn={on.includes(name)}
          onClick={() => editor.chain().focus().toggleMark(name).run()}
        />
      ))}
      <Tool name="plain" onClick={() => plain(editor)} />
    </>
  );
}
