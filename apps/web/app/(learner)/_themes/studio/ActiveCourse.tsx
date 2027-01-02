import { useEffect, useRef, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { CourseRow } from '../../_courses/course-row';
import type { PathDue } from '../../_courses/path-groups';
import { useNextOpening } from '../../_courses/use-next-opening';
import { coursePath } from '../../_ui/routes';
import { CourseStatus } from './course-status';
import styles from './courses.module.css';
import ui from './ui.module.css';

interface ActiveCourseProps {
  row: CourseRow;
  due?: PathDue;
  pickedHere: string | null;
}

/** Nothing can be started or gone on with while the next lesson is closed: its page tells more. */
function actionOf({ state }: CourseRow, opensAt: string | undefined): string {
  if (opensAt) {
    return 'Open';
  }
  return state === 'not_started' ? 'Start' : 'Continue';
}

/** The pressed button goes away with its row, so the focus moves to the course that took its place. */
export function ActiveCourse({ row, due, pickedHere }: ActiveCourseProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (pickedHere === row.courseId) {
      title.current?.focus();
    }
  }, [pickedHere, row.courseId]);
  const opensAt = useNextOpening(row);
  const action = actionOf(row, opensAt);
  return (
    <section className={styles.active} aria-label="Active course" data-course={row.key}>
      <div className={styles.about}>
        <p>Active course</p>
        <h2 ref={title} tabIndex={-1}>
          {row.title}
        </h2>
      </div>
      <div className={styles.progress}>
        <div className={styles.meter}>
          <i style={{ width: `${row.percent ?? 0}%` }} />
        </div>
        <p className={styles.status}>
          <CourseStatus row={row} due={due} opensAt={opensAt} />
        </p>
      </div>
      <ShellLink
        className={`${ui.button} ${styles.go}`}
        data-solid
        href={row.href ?? coursePath(row.courseId)}
        aria-label={`${action} ${row.title}`}
      >
        {action}
      </ShellLink>
    </section>
  );
}
