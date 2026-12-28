'use client';

import type { LessonHistory as History } from '@open-lms/contracts';
import { useEffect, useState, type JSX } from 'react';
import { exactDate } from '../../people/_invite/invited-when';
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

function Lesson({ title, attempt }: History['items'][number]): JSX.Element {
  return (
    <section>
      <S.LessonTitle>{title}</S.LessonTitle>
      {attempt ? (
        <S.Facts>
          <Moment label="Started" at={attempt.startedAt} />
          <Moment label="Last visited" at={attempt.lastActivityAt} />
          {attempt.completedAt ? <Moment label="Finished" at={attempt.completedAt} /> : null}
        </S.Facts>
      ) : (
        'Not started'
      )}
    </section>
  );
}

interface Props {
  courseId: string;
  row: LearnerRow;
}

/** The list supplies a fresh row on refresh. Discard answers for an older row, even in flight. */
function useHistory({ courseId, row }: Props) {
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState<{ row: LearnerRow; data: History | null }>();
  const history = reply?.row === row ? reply.data : undefined;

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
  }, [courseId, row, open]);

  const toggle = () => {
    setReply(undefined);
    setOpen(!open);
  };
  return { history, busy: open && !history, failed: history === null, toggle };
}

export function LessonHistory(props: Props): JSX.Element {
  const { history, busy, failed, toggle } = useHistory(props);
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
      {failed ? <div role="alert">Could not load lesson history. Try again.</div> : null}
      {history?.items.length === 0 ? <div role="status">No lessons in this course.</div> : null}
      {history?.items.map((lesson) => (
        <Lesson key={lesson.id} {...lesson} />
      ))}
    </div>
  );
}
