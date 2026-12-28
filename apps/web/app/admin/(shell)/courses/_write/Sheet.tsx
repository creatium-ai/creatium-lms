'use client';

import type { Editor } from '@tiptap/core';
import { EditorContent } from '@tiptap/react';
import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import type { JSX, KeyboardEvent, Ref, ReactNode } from 'react';
import { Chapters } from './Chapters';
import { AddMenu } from './AddMenu';
import { StartFrom } from './StartFrom';
import type { AddMenuState } from './useAddMenu';
import type { Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';
import { Words } from './words-styles';
import * as S from './write-styles';

interface SheetProps {
  editor: Editor;
  writing: Writing;
  menu: AddMenuState;
  heading?: ReactNode;
  zoom?: number;
}

type TitleProps = Pick<SheetProps, 'editor' | 'writing'> & { inputRef?: Ref<HTMLTextAreaElement> };

/** Both layouts edit the same lesson title. Enter takes the writer into the page. */
export function WriterTitle({ editor, writing, inputRef }: TitleProps): JSX.Element {
  const toWords = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      editor.commands.focus('start');
    }
  };
  return (
    <S.Title
      ref={inputRef}
      autoFocus={writing.title === ''}
      aria-label={C.title}
      placeholder={C.title}
      rows={1}
      maxLength={MAX_TITLE_LENGTH}
      value={writing.title}
      onKeyDown={toWords}
      onChange={(event) => writing.setTitle(event.target.value.replace(/\s*\n\s*/g, ' '))}
    />
  );
}

/** The page as the learner sees it, with a single editable title. */
export function Sheet({ editor, writing, menu, heading, zoom = 1 }: SheetProps): JSX.Element {
  const onTyping = (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest('[data-page-draft]')) {
      return;
    }
    menu.onTyping(event);
  };
  return (
    <S.Sheet
      // Under the last words there is only more of the page to write on.
      onClick={(event) =>
        event.target === event.currentTarget ? editor.commands.focus('end') : undefined
      }
    >
      {heading ?? <WriterTitle editor={editor} writing={writing} />}
      <Chapters book={writing.book} editor={editor} />
      <Words onKeyDownCapture={onTyping}>
        <EditorContent editor={editor} />
        <StartFrom editor={editor} writing={writing} menuOpen={menu.way !== null} />
        <AddMenu editor={editor} menu={menu} zoom={zoom} />
      </Words>
    </S.Sheet>
  );
}
