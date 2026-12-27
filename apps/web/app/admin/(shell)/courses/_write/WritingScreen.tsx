'use client';

import type { Editor } from '@tiptap/core';
import { Button } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { Desk, useDesk } from './Desk';
import { EditorFrame } from './_frame/EditorFrame';
import { frameEnabled } from './_frame/enabled';
import { SaveNote } from './SaveNote';
import { Sheet } from './Sheet';
import { usePageEditor, type Pictures } from './usePageEditor';
import { usePictures } from './usePictures';
import type { Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

export interface WritingScreenProps {
  writing: Writing;
  /** An existing lesson was loaded and the title still matches it. */
  hasSavedPage?: boolean;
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
  const note = <SaveNote {...props} pictures={pictures} isStuck={isStuck} />;
  const out = (
    <S.Out>
      <Button loading={isClosing} onClick={() => void done()}>
        {C.done}
      </Button>
    </S.Out>
  );
  return editor ? (
    <Page editor={editor} pictures={pictures} writing={writing} note={note} out={out} />
  ) : (
    <S.Bar>
      {note}
      {out}
    </S.Bar>
  );
}

interface PageProps {
  editor: Editor;
  pictures: Pictures;
  writing: Writing;
  note: ReactNode;
  out: ReactNode;
}

function Page({ editor, pictures, writing, note, out }: PageProps): JSX.Element {
  const desk = useDesk({ editor, pictures });
  if (frameEnabled()) {
    return <EditorFrame desk={desk} writing={writing} note={note} out={out} />;
  }
  return (
    <>
      <S.Bar>
        {note}
        <Desk {...desk} />
        {out}
      </S.Bar>
      <Sheet editor={editor} writing={writing} menu={desk.menu} />
    </>
  );
}
