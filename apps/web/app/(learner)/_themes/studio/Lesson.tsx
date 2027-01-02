'use client';

import { CloseIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { UnderFrame, type LessonFrameProps } from '../../_course/look';
import { shareOf } from '../../_course/use-course';
import { percentOf } from '../../_courses/course-row';
import { accessOf } from '../../_courses/access';
import { AccessLine, AndAccess } from '../../_courses/AccessLine';
import { AndDueDay, DueDay } from '../../_courses/DueDay';
import { completedOn } from '../../_courses/completed-on';
import { LocalDate } from '../../_courses/LocalDate';
import { GradeSlot } from '../../_grades/GradePlacement';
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

type StandingProps = Pick<LessonFrameProps, 'lesson' | 'due'>;

/** How it is completed, how far it is, and its days, with a dot between two of them. */
function ToDo({ lesson, due = null }: StandingProps): JSX.Element {
  const { completion } = lesson.course;
  const percent = percentOf(shareOf(lesson));
  const rule =
    completion?.rule === 'watched_share' ? `Watch ${completion.percent}% to complete` : null;
  const far = percent > 0 ? `${percent}% done` : null;
  const facts = [rule, far].filter(Boolean).join(' · ');
  const Due = facts === '' ? DueDay : AndDueDay;
  const Access = facts === '' && due === null ? AccessLine : AndAccess;
  return (
    <p>
      {facts}
      {due === null ? null : <Due due={due} />}
      {/* Once it closed, the notice in place of the player says so. */}
      <Access access={lesson.ended ? null : accessOf(lesson)} />
    </p>
  );
}

/** One quiet line under the player. Once it is done, when that was. */
function Standing({ lesson, due }: StandingProps): JSX.Element {
  const done = lesson.state === 'completed';
  return (
    <div className={styles.standing}>
      <p role="status">{done ? <CompletedOn at={completedOn(lesson)} /> : null}</p>
      {done ? null : <ToDo lesson={lesson} due={due} />}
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
export function Lesson({
  title,
  lesson,
  due,
  back,
  children,
  after,
}: LessonFrameProps): JSX.Element {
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
        {after}
        <GradeSlot className={styles.grades} />
      </div>
    </div>
  );
}
