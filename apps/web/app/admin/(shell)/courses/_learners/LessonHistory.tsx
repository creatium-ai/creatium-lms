'use client';

import type { LessonHistory as History } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { exactDate } from '../../people/_invite/invited-when';
import { LessonMark } from '../_mark/LessonMark';
import type { HistoryLesson, LessonMarking, Said } from '../_mark/useLessonMark';
import * as S from './dialog-styles';
import { readLessonHistory } from './history-action';
import type { LearnerRow } from './model';

function Moment({ label, at }: { label: string; at: string }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <time dateTime={at}>{exactDate(at)}</time>
      </dd>
    </div>
  );
}

interface LessonProps {
  lesson: HistoryLesson;
  marking?: LessonMarking;
}

function Lesson({ lesson, marking }: LessonProps): JSX.Element {
  const { title, attempt, mark } = lesson;
  return (
    <section>
      <S.LessonTitle>{title}</S.LessonTitle>
      {attempt ? (
        <S.Facts>
          <Moment label="Started" at={attempt.startedAt} />
          <Moment label="Last visited" at={attempt.lastActivityAt} />
          {attempt.completedAt ? <Moment label="Finished" at={attempt.completedAt} /> : null}
        </S.Facts>
      ) : null}
      {attempt || mark ? null : 'Not started'}
      <LessonMark lesson={lesson} marking={marking} />
    </section>
  );
}

interface Props {
  courseId: string;
  row: LearnerRow;
  /** May mark a lesson as completed. */
  canMark?: boolean;
}

/** The list supplies a fresh row on refresh. Discard answers for an older row, even in flight. */
function useHistory({ courseId, row }: Props) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState<{ row: LearnerRow; data: History | null }>();
  const history = reply?.row === row ? reply.data : undefined;
  const [reads, setReads] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    let current = true;
    void readLessonHistory({ courseId, userId: row.userId })
      .catch(() => null)
      .then((data) => {
        if (current) {
          setReply({ row, data });
          if (data === null) {
            setOpen(false);
          }
        }
      });
    return () => {
      current = false;
    };
  }, [courseId, row, open, reads]);

  const toggle = () => {
    setReply(undefined);
    setOpen(!open);
  };
  const readAgain = () => setReads((count) => count + 1);
  return { history, busy: open && !history, failed: history === null, toggle, readAgain };
}

/** What came of a change stays while the lessons are read again. */
function useMarking({ courseId, row, canMark }: Props, readAgain: () => void) {
  const [said, setSaid] = useState<Said | null>(null);
  const onAnswer = (answer: Said) => {
    setSaid(answer);
    readAgain();
  };
  const isCourseCompleted = row.completedAt !== null;
  const marking = { courseId, userId: row.userId, isCourseCompleted, onAnswer };
  return { said, marking: canMark && !row.removed ? marking : undefined };
}

export function LessonHistory(props: Props): JSX.Element {
  const { history, busy, failed, toggle, readAgain } = useHistory(props);
  const { said, marking } = useMarking(props, readAgain);
  return (
    <div>
      <S.More
        variant="tertiary"
        aria-expanded={Boolean(history)}
        loading={busy}
        busyLabel="Loading lesson history"
        onClick={toggle}
      >
        {history ? 'Hide lesson history' : 'Show lesson history'}
      </S.More>
      <div role={said && !said.ok ? 'alert' : 'status'}>
        {said ? <Notice tone={said.ok ? 'info' : 'warning'}>{said.text}</Notice> : null}
      </div>
      {failed ? <div role="alert">Could not load lesson history. Try again.</div> : null}
      {history?.items.length === 0 ? <div role="status">No lessons in this course.</div> : null}
      {history?.items.map((lesson) => (
        <Lesson key={lesson.id} lesson={lesson} marking={marking} />
      ))}
    </div>
  );
}
