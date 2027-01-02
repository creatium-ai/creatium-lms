import type { JSX, ReactNode } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { addedText } from '../../_courses/course-row';
import type { HomeCourse } from '../../_home/model';
import { NextDay } from '../../_learning/LockReason';
import styles from './active.module.css';
import lessonStyles from './next.module.css';
import { LessonIcon } from '../paper/LessonIcon';
import ui from '../paper/ui.module.css';

/** A longer name is set smaller, so all of it fits. */
const LONG_NAME = 36;
const CIRCLE = { cx: 60, cy: 60, r: 56 };

/** How far the course is, as a circle that fills. */
function Ring({ percent }: { percent: number }): JSX.Element {
  return (
    <div className={styles.ring} role="img" aria-label={`${percent}% done`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle {...CIRCLE} />
        {percent === 0 ? null : (
          <circle {...CIRCLE} pathLength="100" strokeDasharray={`${percent} 100`} />
        )}
      </svg>
      <p>
        <strong>{percent}%</strong> <span>done</span>
      </p>
    </div>
  );
}

/** The lesson that comes next, and how long it still takes. Without a length, what it is. */
function Next({ lesson }: { lesson: NonNullable<HomeCourse['next']> }): JSX.Element {
  const { title, kind, left, href } = lesson;
  const [name = kind] = kind.split(' · ');
  return (
    <ShellLink className={lessonStyles.next} href={href}>
      <span className={lessonStyles.icon}>
        <LessonIcon kind={kind} />
      </span>
      <VisuallyHidden>Next: </VisuallyHidden>
      <b>{title}</b>
      <small>
        {left === undefined ? null : <VisuallyHidden>{name}, </VisuallyHidden>}
        {left ?? name}
      </small>
    </ShellLink>
  );
}

function wordsOf({ about, added, opensAt }: HomeCourse, hasFinishedAll: boolean): ReactNode {
  if (opensAt) {
    return <NextDay iso={opensAt} />;
  }
  if (hasFinishedAll) {
    return 'You have finished all your courses';
  }
  return added ? addedText(added) : about;
}

/** The course the person is on, and the way to go on with it. */
export function BoardCourse(props: { course: HomeCourse; hasFinishedAll: boolean }): JSX.Element {
  const { title, percent, action, href, next } = props.course;
  const words = wordsOf(props.course, props.hasFinishedAll);
  return (
    <section className={styles.course} aria-label="Active course">
      <h2 data-long={title.length > LONG_NAME || undefined}>{title}</h2>
      {words === undefined ? null : <p className={styles.about}>{words}</p>}
      <ShellLink
        className={`${ui.button} ${styles.go}`}
        href={href}
        aria-label={`${action} ${title}`}
      >
        {action}
      </ShellLink>
      <Ring percent={percent ?? 0} />
      {next === undefined ? null : <Next lesson={next} />}
    </section>
  );
}
