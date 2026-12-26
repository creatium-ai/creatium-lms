'use client';

import { CloseIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { UnderFrame, type LessonFrameProps } from '../../_course/look';
import { shareOf } from '../../_course/use-course';
import { percentOf } from '../../_courses/course-row';
import { accessOf } from '../../_courses/access';
import { AndAccess } from '../../_courses/AccessLine';
import { AndDueDay, DueDay } from '../../_courses/DueDay';
import { LocalDate } from '../../_courses/LocalDate';
import styles from './lesson.module.css';

/** These fill the panel and are left by an arrow. The rest is closed. */
const TALKS: ReadonlySet<string | null> = new Set(['coach', 'roleplay']);

function CompletedOn({ at }: { at: string | null }): JSX.Element {
  return at === null ? (
    <>Completed</>
  ) : (
    <>
      Completed on <LocalDate iso={at} />
    </>
  );
}

/** One quiet line: how it is completed, how far it is and its day. Once it is done, when that was. */
function Standing({ lesson, due = null }: Pick<LessonFrameProps, 'lesson' | 'due'>): JSX.Element {
  const { completion } = lesson.course;
  const percent = percentOf(shareOf(lesson));
  const done = lesson.state === 'completed';
  const rule =
    completion?.rule === 'watched_share' ? `Watch ${completion.percent}% to complete` : null;
  const far = percent > 0 ? `${percent}% done` : null;
  const facts = [rule, far].filter(Boolean).join(' · ');
  const Due = facts === '' ? DueDay : AndDueDay;
  return (
    <div className={styles.standing}>
      <p role="status">{done ? <CompletedOn at={lesson.completedAt} /> : null}</p>
      {done ? null : (
        <p>
          {facts}
          {due === null ? null : <Due due={due} />}
          <AndAccess access={accessOf(lesson)} />
        </p>
      )}
    </div>
  );
}

function Leave({ talks, back }: { talks: boolean } & Pick<LessonFrameProps, 'back'>) {
  return (
    <ShellLink
      className={styles.leave}
      href={back.href}
      aria-label={`${talks ? 'Back' : 'Close and go back'} to ${back.title}`}
    >
      {talks ? (
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5m7-7-7 7 7 7" />
        </svg>
      ) : (
        <CloseIcon size={20} />
      )}
    </ShellLink>
  );
}

/** A lesson over the whole screen: the room dark and out of focus, and the player in one panel. */
export function Lesson({ title, lesson, due, back, children }: LessonFrameProps): JSX.Element {
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const talks = TALKS.has(lesson.course.activity ?? lesson.course.kind);
  return (
    <div className={styles.lesson} data-lesson>
      <div className={styles.behind} />
      <div className={styles.window} data-talks={talks || undefined}>
        <h1 className={styles.title}>{title}</h1>
        <Leave talks={talks} back={back} />
        <div className={styles.player}>
          <UnderFrame value={under}>{children}</UnderFrame>
        </div>
      </div>
      <div className={styles.under}>
        <div ref={setUnder} className={styles.finish} />
        <Standing lesson={lesson} due={due} />
      </div>
    </div>
  );
}
