import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { HomeCourse } from '../../_home/model';
import styles from './board.module.css';
import ui from './ui.module.css';

/** A longer name is set smaller, so all of it fits. */
const LONG_NAME = 36;

/** How far the course is, as a circle that fills. */
function Ring({ percent }: { percent: number }): JSX.Element {
  return (
    <div className={styles.ring}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="54" />
        {percent === 0 ? null : (
          <circle cx="60" cy="60" r="54" pathLength="100" strokeDasharray={`${percent} 100`} />
        )}
      </svg>
      <p>
        <strong>{percent}%</strong> <span>done</span>
      </p>
    </div>
  );
}

/** The course the person is on, and the way to go on with it. */
export function BoardCourse(props: { course: HomeCourse; hasFinishedAll: boolean }): JSX.Element {
  const { title, percent, action, href, about } = props.course;
  const words = props.hasFinishedAll ? 'You have finished all your courses' : about;
  return (
    <section className={styles.course} aria-label="Active course">
      <h2 data-long={title.length > LONG_NAME || undefined}>{title}</h2>
      {words === null ? null : <p className={styles.about}>{words}</p>}
      <ShellLink
        className={`${ui.button} ${styles.go}`}
        href={href}
        aria-label={`${action} ${title}`}
      >
        {action}
      </ShellLink>
      <Ring percent={percent ?? 0} />
    </section>
  );
}
