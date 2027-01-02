'use client';

import Modal from '@mui/material/Modal';
import type { LessonPage } from '@open-lms/contracts';
import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { useOldPage } from '../../../../_update/old-page';
import { placed, type Packing } from './packing';
import { PAGE_CALLS } from './pages-client';
import { useWriting, type Renamed, type Written } from './useWriting';
import { WRITE_COPY as C } from './write-copy';
import * as S from './write-styles';
import { WritingScreen } from './WritingScreen';

export interface PageWriterProps {
  /** What the lesson is called now, or nothing for a new one. */
  title: string;
  /** The page to go on with. Null: the first words make a new one. */
  pageId: string | null;
  /** Where the course's history stays until its next save. */
  savedPageId?: string | null;
  /** The page is that of something else, such as the library: a change goes into a new one. */
  isCopy?: boolean;
  /** What holds it knows this very page: it keeps its title, and never goes on as a new one. */
  isInPlace?: boolean;
  /** False while the course does not have it yet: the words are kept, and the course is not. */
  isInCourse?: boolean;
  /** "Done" saves the course too, with everything that was changed in it. */
  savesCourse?: boolean;
  renamed?: Renamed;
  /** Left out where a page can have no package. */
  packing?: Packing;
  /** Each time something was kept, and once at the end. */
  onWritten: (written: Written) => void;
  onClose: () => void | Promise<boolean>;
  onLeave: () => void;
  /** What holds the page was changed by somebody else: said here, over the words. */
  meanwhile?: string | null;
}

type Opened = { page: LessonPage | null } | 'opening' | 'failed';

function useOpened(pageId: string | null, round: number): Opened {
  const [opened, setOpened] = useState<Opened>(pageId === null ? { page: null } : 'opening');
  useEffect(() => {
    let isLeft = false;
    if (pageId !== null) {
      void PAGE_CALLS.read(pageId).then((answer) =>
        isLeft ? undefined : setOpened(answer.ok ? { page: answer.data } : 'failed'),
      );
    }
    return () => {
      isLeft = true;
    };
  }, [pageId, round]);
  return opened;
}

type OpenProps = PageWriterProps & { page: LessonPage | null; onReread: () => void };

function Open(props: OpenProps): JSX.Element {
  const { title, isCopy = false, isInPlace = false, packing, onWritten, savedPageId } = props;
  const [page] = useState(
    () => props.page && { ...props.page, doc: placed(props.page.doc, packing?.has === true) },
  );
  const writing = useWriting({ title, page, savedPageId, isCopy, isInPlace, onWritten });
  const hasSavedPage = page !== null && !isCopy && writing.title === title;
  return (
    <WritingScreen
      key={writing.book.current?.id}
      {...props}
      writing={writing}
      hasSavedPage={hasSavedPage}
    />
  );
}

function NotOpen({ opened, onAgain, onLeave }: NotOpenProps): JSX.Element {
  return (
    <S.Center>
      {opened === 'opening' ? (
        <Spinner size="lg" label={C.loading} />
      ) : (
        <>
          <Notice tone="warning">{C.notOpened}</Notice>
          <Button onClick={onAgain}>{C.again}</Button>
          <S.Quiet type="button" onClick={onLeave}>
            {C.close}
          </S.Quiet>
        </>
      )}
    </S.Center>
  );
}
interface NotOpenProps {
  opened: 'opening' | 'failed';
  onAgain: () => void;
  onLeave: () => void;
}

/** The writing screen, over the page it was opened from. */
export default function PageWriter(props: PageWriterProps): JSX.Element {
  // What is being written keeps its place, whatever its holder calls its page meanwhile.
  const [{ pageId, round }, setReading] = useState({ pageId: props.pageId, round: 0 });
  const again = () => setReading({ pageId: props.pageId, round: round + 1 });
  // Both would hold the focus, and take it from each other without an end.
  const { isAsked: hasNotice } = useOldPage();
  return (
    // The menu's Escape listener runs on document. Let the event reach it.
    <Modal
      open
      hideBackdrop
      disableEnforceFocus={hasNotice}
      disableEscapeKeyDown
      aria-label={C.screen}
      data-lesson-print
    >
      <S.Screen data-lesson-print role="dialog" aria-modal="true" aria-label={C.screen}>
        <Reader key={round} {...props} pageId={pageId} round={round} onAgain={again} />
      </S.Screen>
    </Modal>
  );
}

type ReaderProps = PageWriterProps & { round: number; onAgain: () => void };

function Reader({ round, onAgain, ...props }: ReaderProps): JSX.Element {
  const opened = useOpened(props.pageId, round);
  return typeof opened === 'string' ? (
    <NotOpen opened={opened} onAgain={onAgain} onLeave={props.onLeave} />
  ) : (
    <Open {...props} page={opened.page} onReread={onAgain} />
  );
}
