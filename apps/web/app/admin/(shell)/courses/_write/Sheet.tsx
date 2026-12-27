'use client';

import type { Editor } from '@tiptap/core';
import { EditorContent } from '@tiptap/react';
import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import type { JSX, KeyboardEvent } from 'react';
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
}

/** The title and the page under it, as a learner sees them. */
export function Sheet({ editor, writing, menu }: SheetProps): JSX.Element {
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
      <Words onKeyDownCapture={menu.onTyping}>
        <EditorContent editor={editor} />
        {menu.way === null ? <StartFrom editor={editor} /> : null}
        <AddMenu editor={editor} menu={menu} />
      </Words>
    </S.Sheet>
  );
}
