'use client';

import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';
import { AddressPanel } from './AddressPanel';
import { cleanDoc } from './clean-doc';
import { EXTENSIONS } from './extensions';
import { cleanPaste, losesPictures, picturesIn } from './paste';
import { SaveNote } from './SaveNote';
import { Toolbar, type Panel } from './Toolbar';
import { usePictures } from './usePictures';
import type { Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

type Pictures = ReturnType<typeof usePictures>;

/** The editor, with what goes into it and what comes out held to what a page can have. */
function usePageEditor({ start, write }: Writing, pictures: Pictures): Editor | null {
  const mine = useRef<Editor | null>(null);
  const take = (data: DataTransfer | null): boolean => {
    const files = picturesIn(data);
    const html = data?.getData('text/html') ?? '';
    pictures.leaveOut(losesPictures(html));
    // Word puts a picture of the words beside the words. Then the words are what is meant.
    if (files.length === 0 || html || mine.current === null) {
      return false;
    }
    void pictures.add(mine.current, files);
    return true;
  };
  return useEditor({
    extensions: EXTENSIONS,
    // Null makes the first empty line. A page without any line has nowhere to write.
    content: start.content.length === 0 ? null : start,
    editorProps: {
      attributes: { 'aria-label': C.body, role: 'textbox', 'aria-multiline': 'true' },
      transformPastedHTML: cleanPaste,
      handleKeyDown: () => {
        pictures.leaveOut(false);
        return false;
      },
      handlePaste: (_view, event) => take(event.clipboardData),
      handleDrop: (_view, event, _slice, isMoved) => !isMoved && take(event.dataTransfer),
    },
    onCreate: ({ editor }) => (mine.current = editor),
    onUpdate: ({ editor }) => write(cleanDoc(editor.getJSON())),
  });
}

interface PictureInputProps {
  editor: Editor;
  pictures: Pictures;
}

function usePicturePicker({ editor, pictures }: PictureInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const picker = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      hidden
      onChange={(event) => {
        void pictures.add(editor, [...(event.target.files ?? [])]);
        event.target.value = '';
      }}
    />
  );
  return { picker, pick: () => input.current?.click() };
}

/** The toolbar, and what one of its tools asks for. */
function Desk({ editor, pictures }: PictureInputProps): JSX.Element {
  const [panel, setPanel] = useState<Panel | null>(null);
  const { picker, pick } = usePicturePicker({ editor, pictures });
  return (
    <S.Desk>
      <Toolbar
        editor={editor}
        panel={panel}
        onPanel={(next) => setPanel(panel === next ? null : next)}
        onPicture={pick}
        isAdding={pictures.isAdding}
      />
      {panel === null ? null : (
        <AddressPanel key={panel} editor={editor} panel={panel} onClose={() => setPanel(null)} />
      )}
      {picker}
    </S.Desk>
  );
}

interface SheetProps {
  editor: Editor;
  writing: Writing;
}

function Sheet({ editor, writing }: SheetProps): JSX.Element {
  const toWords = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      editor.commands.focus('start');
    }
  };
  return (
    <S.Sheet
      // Under the last words there is only more of the page to write on.
      onClick={(event) =>
        event.target === event.currentTarget ? editor.commands.focus('end') : undefined
      }
    >
      <S.Title
        autoFocus={writing.title === ''}
        aria-label={C.title}
        placeholder={C.title}
        rows={1}
        maxLength={MAX_TITLE_LENGTH}
        value={writing.title}
        onKeyDown={toWords}
        onChange={(event) => writing.setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
      />
      <S.Words>
        <EditorContent editor={editor} />
      </S.Words>
    </S.Sheet>
  );
}

export interface WritingScreenProps {
  writing: Writing;
  /** Reads the page again, for what someone else saved. */
  onReread: () => void;
  /** Everything is kept. False when what holds the page could not keep it: the screen stays. */
  onClose: () => void | Promise<boolean>;
  /** Goes away with what is kept so far. */
  onLeave: () => void;
}

/** A calm sheet to write a lesson on. It is kept while it is written. */
export function WritingScreen(props: WritingScreenProps): JSX.Element {
  const { writing, onClose } = props;
  const pictures = usePictures();
  const editor = usePageEditor(writing, pictures);
  const [isStuck, setStuck] = useState(false);
  const [isClosing, setClosing] = useState(false);
  const done = async () => {
    setClosing(true);
    const isKept = (await writing.finish()) && (await onClose()) !== false;
    // Left when it is kept. This only counts while the screen stays.
    setClosing(false);
    setStuck(!isKept);
  };
  return (
    <>
      <S.Bar>
        <SaveNote {...props} pictures={pictures} isStuck={isStuck} />
        {editor ? <Desk editor={editor} pictures={pictures} /> : null}
        <S.Out>
          <Button loading={isClosing} onClick={() => void done()}>
            {C.done}
          </Button>
        </S.Out>
      </S.Bar>
      {editor ? <Sheet editor={editor} writing={writing} /> : null}
    </>
  );
}
