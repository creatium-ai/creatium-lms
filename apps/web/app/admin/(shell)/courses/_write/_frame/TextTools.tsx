'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import type { Panel, useDesk } from '../Desk';
import { Tool } from '../Tool';
import { useMore } from './ToolRow';

type Desk = Pick<ReturnType<typeof useDesk>, 'editor' | 'panel' | 'setPanel'>;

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

/** One thing is open at a time: what a tool asks for, or the tools that have no room. */
export function usePanelTools({ panel, setPanel }: Omit<Desk, 'editor'>) {
  const more = useMore();
  const togglePanel = (next: Panel) => {
    if (panel === next) {
      setPanel(null);
    } else {
      more.close();
      setPanel(next);
    }
  };
  return { more, togglePanel };
}

export function Panels({
  desk,
  names,
  onPanel,
}: {
  desk: Omit<Desk, 'setPanel'>;
  names: readonly ('color' | 'highlight' | 'link' | 'embed' | 'table')[];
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
