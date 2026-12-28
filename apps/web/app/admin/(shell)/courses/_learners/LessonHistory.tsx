'use client';

import type { EnrolmentParams, LessonHistory as History } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { exactDate } from '../../people/_invite/invited-when';
import * as S from './dialog-styles';
import { readLessonHistory } from './history-action';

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

export function LessonHistory(params: EnrolmentParams): JSX.Element {
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (history) {
      setHistory(null);
      return;
    }
    setBusy(true);
    setFailed(false);
    const result = await readLessonHistory(params).catch(() => null);
    setBusy(false);
    setFailed(result === null);
    setHistory(result);
  }

  return (
    <div>
      <S.More
        variant="tertiary"
        aria-expanded={history !== null}
        loading={busy}
        busyLabel="Loading lesson history"
        onClick={() => void toggle()}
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
