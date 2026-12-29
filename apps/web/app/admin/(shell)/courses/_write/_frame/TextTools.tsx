'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import type { Panel, useDesk } from '../Desk';
import { Tool } from '../Tool';

type Desk = ReturnType<typeof useDesk>;

const MARKS = ['bold', 'italic', 'underline'] as const;
export function Marks({ editor }: { editor: Editor }): JSX.Element {
  const active = useEditorState({
    editor,
    selector: () => MARKS.filter((name) => editor.isActive(name)),
  });
  return (
    <>
      {MARKS.map((name) => (
        <Tool
          key={name}
          name={name}
          isOn={active.includes(name)}
          onClick={() => editor.chain().focus().toggleMark(name).run()}
        />
      ))}
    </>
  );
}

export function Panels({
  desk,
  names,
  onPanel,
}: {
  desk: Desk;
  names: readonly ('color' | 'highlight' | 'link' | 'embed')[];
  onPanel: (next: Panel) => void;
}): JSX.Element {
  const { editor, panel } = desk;
  const active = useEditorState({
    editor,
    selector: () => names.filter((name) => editor.isActive(name)),
  });
  return (
    <>
      {names.map((name) => (
        <Tool
          key={name}
          name={name}
          isOn={panel === name || active.includes(name)}
          onClick={() => onPanel(name)}
        />
      ))}
    </>
  );
}
