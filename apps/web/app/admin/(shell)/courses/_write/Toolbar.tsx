'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useState, type JSX, type ReactNode } from 'react';
import { ToolIcon, type ToolName } from './ToolIcon';
import type { AddMenuState } from './useAddMenu';
import { WRITE_COPY as C } from './write-copy';
import * as S from './tool-styles';

/** What a tool asks for under the toolbar. */
export type Panel = 'link' | 'video' | 'embed' | 'button';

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
  link: editor.isActive('link'),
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

interface ToolProps {
  name: ToolName;
  onClick: () => void;
  /** Whether it is on for the words that are chosen. Left out for one that only does something. */
  isOn?: boolean;
  /** For one that opens a menu: whether it is open. */
  isOpen?: boolean;
  disabled?: boolean;
}

export const Tool = ({ name, onClick, isOn, isOpen, disabled }: ToolProps): JSX.Element => (
  <S.Tool
    type="button"
    aria-label={C[name]}
    title={C[name]}
    aria-pressed={isOn}
    aria-haspopup={isOpen === undefined ? undefined : 'listbox'}
    aria-expanded={isOpen}
    disabled={disabled}
    // The words stay chosen while a tool is pressed.
    onMouseDown={(event) => event.preventDefault()}
    onClick={onClick}
  >
    <ToolIcon name={name} />
  </S.Tool>
);

export interface ToolbarProps {
  editor: Editor;
  panel: Panel | null;
  onPanel: (panel: Panel) => void;
  menu: AddMenuState;
  isAdding: boolean;
}

/** What waits behind "More tools" on a phone. */
type Rest = 'open' | 'closed';

interface GroupProps {
  rest?: Rest;
  children: ReactNode;
}
const Group = ({ rest, children }: GroupProps): JSX.Element => (
  <S.Tools data-rest={rest}>{children}</S.Tools>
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

/** Lists and links, and what takes a step back. */
function RestTools({ editor, panel, onPanel, on, rest }: RestToolsProps): JSX.Element {
  const go = () => editor.chain().focus();
  return (
    <>
      <Group rest={rest}>
        <Tool name="bullets" isOn={on.bullets} onClick={() => go().toggleBulletList().run()} />
        <Tool name="numbers" isOn={on.numbers} onClick={() => go().toggleOrderedList().run()} />
        <Tool name="link" isOn={on.link || panel === 'link'} onClick={() => onPanel('link')} />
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

/** One slim row over the page. On a phone, most of it waits behind a button. */
export function Toolbar(props: ToolbarProps): JSX.Element {
  const { editor, menu, isAdding } = props;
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
      <S.More data-more>
        <Tool name="more" isOn={isOpen} onClick={() => setOpen(!isOpen)} />
      </S.More>
      <RestTools {...props} on={on} rest={rest} />
    </S.Toolbar>
  );
}
