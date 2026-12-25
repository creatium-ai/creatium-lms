import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { addedText } from '../../_courses/course-row';
import { LocalDate } from '../../_courses/LocalDate';
import type { CourseCard } from '../../_home/model';
import { coursePath } from '../../_ui/routes';
import styles from './board-courses.module.css';
import { Cover } from '../paper/Cover';

type Tone = 'late' | CourseCard['state'];

const LABEL: Readonly<Record<Tone, string>> = {
  late: 'Overdue',
  in_progress: 'In progress',
  not_started: 'Not started',
  completed: 'Completed',
};

const toneOf = ({ state, due }: CourseCard): Tone => (due?.overdue ? 'late' : state);

/** What was added since they finished it says more than how far it is now. */
const labelOf = (course: CourseCard): string =>
  course.added ? addedText(course.added) : LABEL[toneOf(course)];

/** The day to finish it by, until it is well on its way. */
const dueOf = (course: CourseCard): string | undefined =>
  course.completedAt === undefined && toneOf(course) !== 'in_progress'
    ? course.due?.at
    : undefined;

function Day({ word, iso }: { word: string; iso: string }): JSX.Element {
  return (
    <>
      <VisuallyHidden>{word} </VisuallyHidden>
      <LocalDate iso={iso} short />
    </>
  );
}

/** The one small fact beside the state: how far, by when, or when it was done. */
function Fact({ course }: { course: CourseCard }): JSX.Element | null {
  const { percent, completedAt, added } = course;
  const due = dueOf(course);
  if (completedAt !== undefined) {
    return <Day word="on" iso={completedAt} />;
  }
  if (due !== undefined) {
    return <Day word="due" iso={due} />;
  }
  return percent === null || added || course.state === 'completed' ? null : <>{percent}%</>;
}

/** A course: its picture, its name and its state. All of it opens the course. */
export function BoardCard({ course }: { course: CourseCard }): JSX.Element {
  const tone = toneOf(course);
  return (
    <li className={styles.card}>
      <Cover title={course.title} picture={course.cover} />
      <h3>
        <ShellLink href={coursePath(course.id)}>{course.title}</ShellLink>
      </h3>
      <div className={styles.low}>
        <span className={styles.state} data-state={tone}>
          {tone === 'completed' ? (
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m5.5 12.5 4.2 4.2 9-9.5" />
            </svg>
          ) : null}
          {labelOf(course)}
        </span>
        <span className={styles.fact} data-due={dueOf(course) !== undefined || undefined}>
          <Fact course={course} />
        </span>
      </div>
    </li>
  );
}
