'use client';

import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import { useEditorState } from '@tiptap/react';
import { useState, type JSX } from 'react';
import type { useDesk } from '../Desk';
import { WRITE_COPY as C, countText } from '../write-copy';
import { wordsBetween } from '../word-count';
import { VERSION_COPY } from '../../_copy/course-page';
import { usePrint } from './PrintPage';
import type { FrameView } from './EditorFrame';
import * as S from './styles';

interface Props {
  desk: ReturnType<typeof useDesk>;
  view: FrameView;
  title: string;
  onHistory: (() => void) | null;
}

const item = (label: string, onSelect: () => void, disabled = false): MenuEntry => ({
  id: label.replaceAll(' ', '-'),
  label,
  onSelect,
  disabled,
});

function useEdit({ desk: { editor, setPanel } }: Props): MenuEntry[] {
  const state = useEditorState({
    editor,
    selector: () => ({
      undo: editor.can().undo(),
      redo: editor.can().redo(),
    }),
  });
  return [
    item(C.undo, () => editor.chain().focus().undo().run(), !state.undo),
    item(C.redo, () => editor.chain().focus().redo().run(), !state.redo),
    item(C.find, () => setPanel('find')),
  ];
}

function viewItems(view: FrameView): MenuEntry[] {
  return [
    item('Zoom in', () => view.setZoom(view.zoom + 10), view.zoom >= 120),
    item('Zoom out', () => view.setZoom(view.zoom - 10), view.zoom <= 80),
    item('Reset zoom', () => view.setZoom(100), view.zoom === 100),
    item(view.outline ? 'Hide outline' : 'Show outline', () => view.setOutline(!view.outline)),
    item(view.ruler ? 'Hide ruler' : 'Show ruler', () => view.setRuler(!view.ruler)),
  ];
}

function format({ desk: { editor, setPanel } }: Props): MenuEntry[] {
  const text = () => editor.chain().focus();
  return [
    item(C.bold, () => text().toggleBold().run()),
    item(C.italic, () => text().toggleItalic().run()),
    item(C.underline, () => text().toggleUnderline().run()),
    item(C.strike, () => text().toggleStrike().run()),
    item(C.superscript, () => text().toggleMark('superscript').run()),
    item(C.subscript, () => text().toggleMark('subscript').run()),
    item(C.code, () => text().toggleMark('code').run()),
    item(C.color, () => setPanel('color')),
    item(C.highlight, () => setPanel('highlight')),
    item('Default font', () => text().unsetMark('font').run()),
    item('Sans', () => text().setMark('font', { name: 'sans' }).run()),
    item('Serif', () => text().setMark('font', { name: 'serif' }).run()),
    item('Mono', () => text().setMark('font', { name: 'mono' }).run()),
  ];
}

function countFor({ desk: { editor } }: Props) {
  const { doc, selection } = editor.state;
  const chosen = wordsBetween(doc, selection.from, selection.to);
  return countText(wordsBetween(doc), chosen || undefined);
}

function useGroups(props: Props, count: string): Record<string, MenuEntry[]> {
  const { desk, view } = props;
  const print = usePrint(desk.editor, props.title);
  const rename = () => {
    view.title.current?.focus();
    view.title.current?.select();
  };
  return {
    File: [
      item('Rename lesson', rename),
      item(VERSION_COPY.history, () => props.onHistory?.(), !props.onHistory),
      item('Print or save as PDF', print),
    ],
    Edit: useEdit(props),
    View: viewItems(view),
    Insert: [
      item(C.link, () => desk.setPanel('link')),
      ...desk.choices.map((name) => item(C[name], () => desk.put(name), desk.isAdding)),
    ],
    Format: format(props),
    Tools: [
      item(C.accessibility, () => desk.setPanel('accessibility')),
      item(C.symbol, () => desk.setPanel('symbol')),
      { kind: 'label', id: 'count', label: count },
    ],
  };
}

interface CommandsProps {
  label: string;
  items: MenuEntry[];
  onOpenChange?: (open: boolean) => void;
  compact?: boolean;
}

function Commands({ label, items, onOpenChange, compact }: CommandsProps): JSX.Element {
  return (
    <Menu
      label={label}
      items={items}
      onOpenChange={onOpenChange}
      placement="bottom-start"
      renderTrigger={(trigger) => (
        <button type="button" data-compact={compact} {...trigger}>
          {label}
        </button>
      )}
    />
  );
}

export function FrameMenus(props: Props): JSX.Element {
  const [count, setCount] = useState('');
  const onOpen = (open: boolean) => {
    if (open) {
      setCount(countFor(props));
    }
  };
  const groups = useGroups(props, count);
  const items = Object.entries(groups).flatMap(([label, rows]): MenuEntry[] => [
    { kind: 'heading', id: label, label },
    ...rows,
  ]);
  return (
    <S.Menus aria-label="Lesson menus">
      {Object.entries(groups).map(([name, entries]) => (
        <Commands
          key={name}
          label={name}
          items={entries}
          onOpenChange={name === 'Tools' ? onOpen : undefined}
        />
      ))}
      <Commands label="Menu" items={items} onOpenChange={onOpen} compact />
    </S.Menus>
  );
}
