import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { addedText } from '../../_courses/course-row';
import type { HomeCourse } from '../../_home/model';
import styles from './board.module.css';
import { LessonIcon } from '../paper/LessonIcon';
import ui from '../paper/ui.module.css';

/** A longer name is set smaller, so all of it fits. */
const LONG_NAME = 36;

/** How far the course is, as a circle that fills. */
function Ring({ percent }: { percent: number }): JSX.Element {
  return (
    <div className={styles.ring}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="56" />
        {percent === 0 ? null : (
          <circle cx="60" cy="60" r="56" pathLength="100" strokeDasharray={`${percent} 100`} />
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
    <ShellLink className={styles.next} href={href}>
      <span className={styles.icon}>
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

function wordsOf({ about, added }: HomeCourse, hasFinishedAll: boolean): string | undefined {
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
