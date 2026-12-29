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
export const FORMAT_MARKS = [
  'bold',
  'italic',
  'underline',
  ...NAMES,
  'color',
  'highlight',
  'font',
  'size',
] as const;

/** Takes every look away, and leaves the words and where they lead to. */
export function plain(editor: Editor): void {
  FORMAT_MARKS.reduce((go, name) => go.unsetMark(name), editor.chain().focus()).run();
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

function SizeChoice({ editor, size }: { editor: Editor; size: string }): JSX.Element {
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
  const on = useEditorState({
    editor,
    selector: () => NAMES.filter((name) => editor.isActive(name)),
  });
  return (
    <>
      {NAMES.map((name) => (
        <Tool
          key={name}
          name={name}
          isOn={on.includes(name)}
          onClick={() => editor.chain().focus().toggleMark(name).run()}
        />
      ))}
    </>
  );
}

const STEPS = ['small', '', 'large', 'huge'];

function SizeStep({
  editor,
  size,
  direction,
}: {
  editor: Editor;
  size: string;
  direction: 1 | -1;
}): JSX.Element {
  const next = STEPS[STEPS.indexOf(size) + direction];
  const change = () => {
    const go = editor.chain().focus();
    (next ? go.setMark('size', { size: next }) : go.unsetMark('size')).run();
  };
  return (
    <S.Tool
      type="button"
      aria-label={direction === 1 ? 'Increase text size' : 'Decrease text size'}
      disabled={next === undefined}
      onClick={change}
    >
      {direction === 1 ? '+' : '−'}
    </S.Tool>
  );
}

export function Size({ editor }: { editor: Editor }): JSX.Element {
  const size = useEditorState({
    editor,
    selector: () => String(editor.getAttributes('size').size ?? ''),
  });
  return (
    <>
      <SizeStep editor={editor} size={size} direction={-1} />
      <SizeChoice editor={editor} size={size} />
      <SizeStep editor={editor} size={size} direction={1} />
    </>
  );
}
