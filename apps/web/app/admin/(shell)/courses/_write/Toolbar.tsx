'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useState, type JSX, type ReactNode } from 'react';
import { EditTools } from './EditTools';
import { LineTools } from './LineTools';
import { Tool } from './Tool';
import type { AddMenuState } from './useAddMenu';
import { MoreWordTools } from './WordTools';
import { WRITE_COPY as C } from './write-copy';
import * as S from './tool-styles';

/** What a tool asks for under the toolbar. */
export type Panel =
  | 'link'
  | 'video'
  | 'embed'
  | 'button'
  | 'color'
  | 'highlight'
  | 'accessibility'
  | 'find'
  | 'symbol'
  | 'math'
  | 'footnote';

const STYLES = [
  { value: 'text', label: C.text },
  { value: 'heading', label: C.heading },
  { value: 'small', label: C.smallHeading },
] as const;
type Style = (typeof STYLES)[number]['value'];

function styleOf(editor: Editor): Style {
  if (editor.isActive('heading', { level: 2 })) {
    return 'heading';
  }
  return editor.isActive('heading', { level: 3 }) ? 'small' : 'text';
}

const read = ({ editor }: { editor: Editor }) => ({
  style: styleOf(editor),
  bold: editor.isActive('bold'),
  italic: editor.isActive('italic'),
  underline: editor.isActive('underline'),
  bullets: editor.isActive('bulletList'),
  numbers: editor.isActive('orderedList'),
  checks: editor.isActive('taskList'),
  link: editor.isActive('link'),
  color: editor.isActive('color'),
  highlight: editor.isActive('highlight'),
  canUndo: editor.can().undo(),
  canRedo: editor.can().redo(),
});

function setStyle(editor: Editor, value: string): void {
  const text = editor.chain().focus();
  if (value === 'text') {
    text.setParagraph().run();
  } else {
    text.setHeading({ level: value === 'heading' ? 2 : 3 }).run();
  }
}

export interface ToolbarProps {
  editor: Editor;
  panel: Panel | null;
  onPanel: (panel: Panel) => void;
  menu: AddMenuState;
  isAdding: boolean;
}

/** What waits behind "More tools": on a phone, or everywhere. */
type Rest = 'open' | 'closed';

interface GroupProps {
  rest?: Rest;
  extra?: Rest;
  children: ReactNode;
}
const Group = ({ rest, extra, children }: GroupProps): JSX.Element => (
  <S.Tools data-rest={rest} data-extra={extra}>
    {children}
  </S.Tools>
);

type On = ReturnType<typeof read>;

interface WordToolsProps {
  editor: Editor;
  on: On;
}

function WordTools({ editor, on }: WordToolsProps): JSX.Element {
  const go = () => editor.chain().focus();
  return (
    <Group>
      <Tool name="bold" isOn={on.bold} onClick={() => go().toggleBold().run()} />
      <Tool name="italic" isOn={on.italic} onClick={() => go().toggleItalic().run()} />
      <Tool name="underline" isOn={on.underline} onClick={() => go().toggleUnderline().run()} />
    </Group>
  );
}

type RestToolsProps = ToolbarProps & { on: On; rest: Rest };

/** Colors, lists and links, and what takes a step back. */
function RestTools({ editor, panel, onPanel, on, rest }: RestToolsProps): JSX.Element {
  const go = () => editor.chain().focus();
  return (
    <>
      <Group rest={rest}>
        <Tool name="color" isOn={on.color || panel === 'color'} onClick={() => onPanel('color')} />
        <Tool
          name="highlight"
          isOn={on.highlight || panel === 'highlight'}
          onClick={() => onPanel('highlight')}
        />
      </Group>
      <Group rest={rest}>
        <Tool name="bullets" isOn={on.bullets} onClick={() => go().toggleBulletList().run()} />
        <Tool name="numbers" isOn={on.numbers} onClick={() => go().toggleOrderedList().run()} />
        <Tool name="checks" isOn={on.checks} onClick={() => go().toggleTaskList().run()} />
        <Tool name="link" isOn={on.link || panel === 'link'} onClick={() => onPanel('link')} />
        <Tool name="embed" isOn={panel === 'embed'} onClick={() => onPanel('embed')} />
      </Group>
      <Group rest={rest}>
        <Tool name="undo" disabled={!on.canUndo} onClick={() => go().undo().run()} />
        <Tool name="redo" disabled={!on.canRedo} onClick={() => go().redo().run()} />
      </Group>
    </>
  );
}

const StyleChoice = ({ editor, on }: WordToolsProps): JSX.Element => (
  <S.Style
    aria-label={C.style}
    value={on.style}
    onChange={(event) => setStyle(editor, event.target.value)}
  >
    {STYLES.map(({ value, label }) => (
      <option key={value} value={value}>
        {label}
      </option>
    ))}
  </S.Style>
);

/** One slim row over the page. The rest waits behind a button: on a phone, that is most of it. */
export function Toolbar(props: ToolbarProps): JSX.Element {
  const { editor, menu, isAdding, panel, onPanel } = props;
  const on = useEditorState({ editor, selector: read });
  const [isOpen, setOpen] = useState(false);
  const rest = isOpen ? 'open' : 'closed';
  return (
    <S.Toolbar role="toolbar" aria-label={C.tools}>
      <Group>
        <Tool name="plus" isOpen={menu.way !== null} disabled={isAdding} onClick={menu.toggle} />
      </Group>
      <StyleChoice editor={editor} on={on} />
      <WordTools editor={editor} on={on} />
      <RestTools {...props} on={on} rest={rest} />
      <S.More data-more>
        <Tool name="more" isOn={isOpen} onClick={() => setOpen(!isOpen)} />
      </S.More>
      <Group extra={rest}>
        <MoreWordTools editor={editor} />
        <LineTools editor={editor} />
        {isOpen ? (
          <EditTools
            editor={editor}
            panel={panel}
            onPanel={(next) => {
              if (next === 'find' || next === 'accessibility') {
                setOpen(false);
              }
              onPanel(next);
            }}
          />
        ) : null}
      </Group>
    </S.Toolbar>
  );
}
