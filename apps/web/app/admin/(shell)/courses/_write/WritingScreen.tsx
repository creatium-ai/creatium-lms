'use client';

import type { Editor } from '@tiptap/core';
import { Button } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { useDesk } from './Desk';
import { useHistory } from './_frame/useHistory';
import { EditorFrame } from './_frame/EditorFrame';
import type { PackageAsk, Packing } from './packing';
import { putPart } from './put';
import { PastedNote } from './PastedNote';
import { SaveNote } from './SaveNote';
import { usePageEditor, type Pictures } from './usePageEditor';
import { usePasted } from './usePasted';
import { usePictures } from './usePictures';
import type { Renamed, Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';

export interface WritingScreenProps {
  writing: Writing;
  renamed?: Renamed;
  /** An existing lesson was loaded and the title still matches it. */
  hasSavedPage?: boolean;
  /** False while the course does not have it yet: the words are kept, and the course is not. */
  isInCourse?: boolean;
  /** "Done" saves the course too, with everything that was changed in it. */
  savesCourse?: boolean;
  packing?: Packing;
  /** Reads the page again, for what someone else saved. */
  onReread: () => void;
  /** Everything is kept. False when what holds the page could not keep it: the screen stays. */
  onClose: () => void | Promise<boolean>;
  /** Goes away with what is kept so far. */
  onLeave: () => void;
  /** What holds the page was changed by somebody else. */
  meanwhile?: string | null;
}

interface OutProps {
  isBusy: boolean;
  isClosing: boolean;
  onDone: () => void;
}

const Out = ({ isBusy, isClosing, onDone }: OutProps): JSX.Element => (
  <S.Out>
    <Button disabled={isBusy} loading={isClosing} onClick={onDone}>
      {C.done}
    </Button>
  </S.Out>
);

/** A calm sheet to write a lesson on. It is kept while it is written. */
export function WritingScreen(props: WritingScreenProps): JSX.Element {
  const { writing, onClose } = props;
  const pictures = usePictures();
  const pasted = usePasted(pictures);
  const editor = usePageEditor(writing, pictures, pasted);
  const [isStuck, setStuck] = useState(false);
  const pack = usePack(props, editor);
  const history = useHistory(props, editor);
  const { isClosing, setClosing } = writing;
  // The lesson may be called after a heading in the words, and it is saved under that name now.
  useEffect(() => {
    editor?.setEditable(!isClosing, false);
  }, [editor, isClosing]);
  const done = async () => {
    setClosing(true);
    const isKept = (await writing.keep(false)) && (await onClose()) !== false;
    // Left when it is kept. This only counts while the screen stays.
    setClosing(false);
    setStuck(!isKept);
  };
  const told = history.note ?? pack.told;
  const note = (
    <SaveNote {...props} {...{ pictures, isStuck, told }}>
      <PastedNote editor={editor} pasted={pasted} />
    </SaveNote>
  );
  const out = <Out isBusy={pictures.isAdding} isClosing={isClosing} onDone={() => void done()} />;
  return editor ? (
    <Page
      {...{ editor, pictures, writing, note, out, history }}
      onPackage={writing.book.current ? null : pack.start}
    >
      {pack.dialog}
    </Page>
  ) : (
    <S.LoadingBar>
      {note}
      {out}
    </S.LoadingBar>
  );
}

/** Asks for a package once everything written is kept, and then shows where it plays. */
function usePack({ writing, packing }: WritingScreenProps, editor: Editor | null) {
  const [isAsking, setAsking] = useState(false);
  const [told, setTold] = useState<string | null>(null);
  const ask = packing?.ask;
  const start = async () => {
    setTold(null);
    setAsking(await writing.keep(true));
  };
  const asked: PackageAsk = {
    onAdded: () => {
      if (editor) {
        putPart(editor, { type: 'package' }, { focus: false });
      }
    },
    onRefused: () => setTold(C.packageRefused),
    onClose: () => setAsking(false),
  };
  return {
    told,
    start: ask ? () => void start() : null,
    dialog: isAsking ? ask?.(asked) : null,
  };
}

interface PageProps {
  children: ReactNode;
  history: ReturnType<typeof useHistory>;
  onPackage: (() => void) | null;
  editor: Editor;
  pictures: Pictures;
  writing: Writing;
  note: ReactNode;
  out: ReactNode;
}

function Page(props: PageProps): JSX.Element {
  const { editor, pictures, writing, note, out, onPackage, children } = props;
  const desk = useDesk({ editor, pictures, onPackage });
  return (
    <>
      <EditorFrame history={props.history} desk={desk} writing={writing} note={note} out={out} />
      {children}
    </>
  );
}
