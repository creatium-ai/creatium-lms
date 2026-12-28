'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import type { Panel, useDesk } from '../Desk';
import { Alignment, Indentation, Spacing } from '../LineTools';
import { Tool } from '../Tool';
import type { FrameView } from './EditorFrame';
import { EditTools } from '../EditTools';
import { ToolRow, useMore } from './ToolRow';
import { FontChoice, MoreWordTools, plain, Size } from '../WordTools';
import { WRITE_COPY as C } from '../write-copy';
import * as S from '../tool-styles';

type Desk = ReturnType<typeof useDesk>;

function styleOf(editor: Editor) {
  if (editor.isActive('heading', { level: 2 })) {
    return 'heading';
  }
  return editor.isActive('heading', { level: 3 }) ? 'small' : 'text';
}

function StyleChoice({ editor }: { editor: Editor }): JSX.Element {
  const style = useEditorState({ editor, selector: () => styleOf(editor) });
  const change = (next: string) => {
    const text = editor.chain().focus();
    if (next === 'text') {
      text.setParagraph().run();
    } else {
      text.setHeading({ level: next === 'heading' ? 2 : 3 }).run();
    }
  };
  return (
    <S.Style aria-label={C.style} value={style} onChange={(event) => change(event.target.value)}>
      <option value="text">{C.text}</option>
      <option value="heading">{C.heading}</option>
      <option value="small">{C.smallHeading}</option>
    </S.Style>
  );
}

const MARKS = ['bold', 'italic', 'underline'] as const;
const PALETTE = ['color', 'highlight'] as const;
const LINKS = ['link', 'embed'] as const;
function Marks({ editor }: { editor: Editor }): JSX.Element {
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

function Panels({
  desk,
  names,
  onPanel,
}: {
  desk: Desk;
  names: typeof PALETTE | typeof LINKS;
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

function Lists({ editor }: { editor: Editor }): JSX.Element {
  const on = useEditorState({
    editor,
    selector: () => ({
      checks: editor.isActive('taskList'),
      bullets: editor.isActive('bulletList'),
      numbers: editor.isActive('orderedList'),
    }),
  });
  const go = () => editor.chain().focus();
  return (
    <>
      <Tool name="checks" isOn={on.checks} onClick={() => go().toggleTaskList().run()} />
      <Tool name="bullets" isOn={on.bullets} onClick={() => go().toggleBulletList().run()} />
      <Tool name="numbers" isOn={on.numbers} onClick={() => go().toggleOrderedList().run()} />
    </>
  );
}

function History({ editor }: { editor: Editor }): JSX.Element {
  const can = useEditorState({
    editor,
    selector: () => ({ undo: editor.can().undo(), redo: editor.can().redo() }),
  });
  return (
    <>
      <Tool name="undo" disabled={!can.undo} onClick={() => editor.chain().focus().undo().run()} />
      <Tool name="redo" disabled={!can.redo} onClick={() => editor.chain().focus().redo().run()} />
    </>
  );
}

function Zoom({ view }: { view: FrameView }): JSX.Element {
  return (
    <S.Style
      aria-label="Zoom"
      value={view.zoom}
      onChange={(event) => view.setZoom(Number(event.target.value))}
    >
      {[80, 90, 100, 110, 120].map((percent) => (
        <option key={percent} value={percent}>
          {percent}%
        </option>
      ))}
    </S.Style>
  );
}

function useToolActions({ panel, setPanel, put }: Desk) {
  const more = useMore();
  const togglePanel = (next: Panel) => {
    if (panel === next) {
      setPanel(null);
    } else {
      more.close();
      setPanel(next);
    }
  };
  const picture = () => {
    more.close();
    put('picture');
  };
  return { more, togglePanel, picture };
}

export function FrameToolbar({ desk, view }: { desk: Desk; view: FrameView }): JSX.Element {
  const { editor, panel } = desk;
  const { more, togglePanel, picture } = useToolActions(desk);
  return (
    <ToolRow
      more={more}
      groups={{
        history: <History editor={editor} />,
        zoom: <Zoom view={view} />,
        style: <StyleChoice editor={editor} />,
        font: <FontChoice editor={editor} />,
        size: <Size editor={editor} />,
        marks: <Marks editor={editor} />,
        palette: <Panels desk={desk} names={PALETTE} onPanel={togglePanel} />,
        links: <Panels desk={desk} names={LINKS} onPanel={togglePanel} />,
        picture: <Tool name="picture" disabled={desk.isAdding} onClick={picture} />,
        align: <Alignment editor={editor} />,
        spacing: <Spacing editor={editor} />,
        lists: <Lists editor={editor} />,
        indent: <Indentation editor={editor} />,
        plain: <Tool name="plain" onClick={() => plain(editor)} />,
        plus: (
          <Tool
            name="plus"
            isOpen={desk.menu.way !== null}
            disabled={desk.isAdding}
            onClick={desk.menu.toggle}
          />
        ),
      }}
    >
      <S.Tools>
        <MoreWordTools editor={editor} />
      </S.Tools>
      <EditTools editor={editor} panel={panel} onPanel={togglePanel} />
    </ToolRow>
  );
}
