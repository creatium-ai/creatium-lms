'use client';

import type { CourseWiki } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type JSX } from 'react';
import { LocalDate } from '../../../../(learner)/_courses/LocalDate';
import { unlessOld } from '../../../../_update/old-page';
import { Note } from '../_announcements/styles';
import { CardTitle, Head, PanelCard } from '../_course/panel-styles';
import { EditButton } from '../_outline/details-styles';
import { Writer } from '../_write/Writer';
import type { StartResult } from './actions';
import { noteOf, WIKI_COPY as C, wrongText } from './copy';

interface WikiCardProps {
  courseId: string;
  published: boolean;
  page: CourseWiki['page'];
  start: (courseId: string) => Promise<StartResult>;
}

/** Opens the page, and makes it first where the course has none yet. */
function useOpening({ courseId, page, start }: WikiCardProps) {
  const [pageId, setPageId] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const isStarting = useRef(false);
  const open = async (): Promise<void> => {
    setWrong(null);
    if (page !== null) {
      setPageId(page.id);
      return;
    }
    if (isStarting.current) {
      return;
    }
    isStarting.current = true;
    const result = await unlessOld<StartResult>(start(courseId), { kind: 'lost' });
    isStarting.current = false;
    if (result?.pageId) {
      setPageId(result.pageId);
    } else if (result !== null) {
      setWrong(wrongText(result.kind));
    }
  };
  return { pageId, wrong, open, shut: () => setPageId(null) };
}

/** Each save is there for everyone at once, so what holds the page has nothing to keep. */
const NOTHING = (): void => undefined;

/** The page that the authors of a course write together: who wrote last, and the way to it. */
export function WikiCard(props: WikiCardProps): JSX.Element {
  const { page, published } = props;
  const title = useId();
  const router = useRouter();
  const { pageId, wrong, open, shut } = useOpening(props);
  const close = (): void => {
    shut();
    router.refresh();
  };
  const isWritten = page !== null && !page.isEmpty;
  return (
    <PanelCard role="group" aria-labelledby={title}>
      <Head>
        <CardTitle id={title}>{C.title}</CardTitle>
        <EditButton type="button" onClick={() => void open()}>
          {isWritten ? C.edit : C.write}
        </EditButton>
      </Head>
      <Note>{noteOf(page, published)}</Note>
      {isWritten ? (
        <Note>
          Changed <LocalDate iso={page.editedAt} dayFirst />
          {page.editedBy ? ` by ${page.editedBy}` : null}
        </Note>
      ) : null}
      {wrong === null ? null : <Note role="alert">{wrong}</Note>}
      {pageId === null ? null : (
        <Writer
          title={C.title}
          pageId={pageId}
          isInPlace
          onWritten={NOTHING}
          onClose={close}
          onLeave={close}
        />
      )}
    </PanelCard>
  );
}
