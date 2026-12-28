'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import type { useDesk } from '../Desk';
import { LineTools } from '../LineTools';
import { Tool } from '../Tool';
import type { FrameView } from './EditorFrame';
import type { Panel } from '../Toolbar';
import { FontChoice, plain, SizeChoice } from '../WordTools';
import { WRITE_COPY as C } from '../write-copy';
import * as S from '../tool-styles';

type Desk = ReturnType<typeof useDesk>;

function styleOf(editor: Editor) {
  if (editor.isActive('heading', { level: 2 })) {
    return 'heading';
  }
  return editor.isActive('heading', { level: 3 }) ? 'small' : 'text';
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

function Styles({ editor }: { editor: Editor }): JSX.Element {
  const { style, size } = useEditorState({
    editor,
    selector: () => ({
      style: styleOf(editor),
      size: String(editor.getAttributes('size').size ?? ''),
    }),
  });
  const change = (next: string) => {
    const text = editor.chain().focus();
    if (next === 'text') {
      text.setParagraph().run();
    } else {
      text.setHeading({ level: next === 'heading' ? 2 : 3 }).run();
    }
  };
  return (
    <S.Tools>
      <S.Style aria-label={C.style} value={style} onChange={(event) => change(event.target.value)}>
        <option value="text">{C.text}</option>
        <option value="heading">{C.heading}</option>
        <option value="small">{C.smallHeading}</option>
      </S.Style>
      <FontChoice editor={editor} />
      <SizeStep editor={editor} size={size} direction={-1} />
      <SizeChoice editor={editor} size={size} />
      <SizeStep editor={editor} size={size} direction={1} />
    </S.Tools>
  );
}

const MARKS = ['bold', 'italic', 'underline'] as const;
const PALETTE = ['color', 'highlight'] as const;
const LINKS = ['link', 'embed'] as const;
const selected = ({ editor }: { editor: Editor }) =>
  [...MARKS, ...PALETTE, ...LINKS].filter((name) => editor.isActive(name));

function Marks({ desk }: { desk: Desk }): JSX.Element {
  const { editor, panel, setPanel } = desk;
  const active = useEditorState({ editor, selector: selected });
  const open = (name: Panel) => setPanel(panel === name ? null : name);
  const panelTool = (name: (typeof PALETTE)[number] | (typeof LINKS)[number]) => (
    <Tool
      key={name}
      name={name}
      isOn={panel === name || active.includes(name)}
      onClick={() => open(name)}
    />
  );
  return (
    <>
      <S.Tools>
        {MARKS.map((name) => (
          <Tool
            key={name}
            name={name}
            isOn={active.includes(name)}
            onClick={() => editor.chain().focus().toggleMark(name).run()}
          />
        ))}
      </S.Tools>
      <S.Tools data-palette>{PALETTE.map(panelTool)}</S.Tools>
      <S.Tools>
        {LINKS.map(panelTool)}
        <Tool name="picture" disabled={desk.isAdding} onClick={() => desk.put('picture')} />
      </S.Tools>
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
    <S.Tools>
      <Tool name="checks" isOn={on.checks} onClick={() => go().toggleTaskList().run()} />
      <Tool name="bullets" isOn={on.bullets} onClick={() => go().toggleBulletList().run()} />
      <Tool name="numbers" isOn={on.numbers} onClick={() => go().toggleOrderedList().run()} />
    </S.Tools>
  );
}

function History({ editor }: { editor: Editor }): JSX.Element {
  const can = useEditorState({
    editor,
    selector: () => ({ undo: editor.can().undo(), redo: editor.can().redo() }),
  });
  return (
    <S.Tools>
      <Tool name="undo" disabled={!can.undo} onClick={() => editor.chain().focus().undo().run()} />
      <Tool name="redo" disabled={!can.redo} onClick={() => editor.chain().focus().redo().run()} />
    </S.Tools>
  );
}

/** On a wide screen, put the existing commands within reach without opening More. */
export function FrameToolbar({ desk, view }: { desk: Desk; view: FrameView }): JSX.Element {
  const { editor } = desk;
  return (
    <S.Toolbar role="toolbar" aria-label={C.tools}>
      <History editor={editor} />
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
      <Styles editor={editor} />
      <Marks desk={desk} />
      <S.Tools>
        <LineTools editor={editor} />
      </S.Tools>
      <Lists editor={editor} />
      <S.Tools>
        <Tool name="plain" onClick={() => plain(editor)} />
        <Tool
          name="plus"
          isOpen={desk.menu.way !== null}
          disabled={desk.isAdding}
          onClick={desk.menu.toggle}
        />
      </S.Tools>
    </S.Toolbar>
  );
}
