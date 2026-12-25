import type { JSX, ReactNode } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LocalDate } from '../../_courses/LocalDate';
import type { CourseCard } from '../../_home/model';
import styles from './board-courses.module.css';
import { Cover } from '../paper/Cover';
import { StateBadge, type Tone } from './StateBadge';

export interface CardCourse extends Pick<
  CourseCard,
  'title' | 'percent' | 'added' | 'due' | 'completedAt'
> {
  /** Left out: the default picture that goes with its name. */
  cover?: string;
  /** Null while nobody can say. */
  state: CourseCard['state'] | null;
  /** Null when it can no longer be opened. */
  href: string | null;
}

const toneOf = ({ state, due }: CardCourse): Tone | null => (due?.overdue ? 'late' : state);

/** The day to finish it by, until it is well on its way. */
const dueOf = (course: CardCourse): string | undefined =>
  course.completedAt === undefined && toneOf(course) !== 'in_progress' ? course.due?.at : undefined;

function Day({ word, iso }: { word: string; iso: string }): JSX.Element {
  return (
    <>
      <VisuallyHidden>{word} </VisuallyHidden>
      <LocalDate iso={iso} short />
    </>
  );
}

/** The one small fact beside the state: how far, by when, or when it was done. */
function Fact({ course }: { course: CardCourse }): JSX.Element | null {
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

interface BoardCardProps {
  course: CardCourse;
  /** What the list calls it, to find it again. */
  id?: string;
  /** The course the home is open on. */
  isActive?: boolean;
  /** What a page adds to the card. */
  children?: ReactNode;
}

/** A course: its picture, its name and its state. All of it opens the course. */
export function BoardCard({ course, id, isActive, children }: BoardCardProps): JSX.Element {
  const { title, cover, href } = course;
  const tone = toneOf(course);
  return (
    <li className={styles.card} data-course={id} aria-current={isActive || undefined}>
      <Cover title={title} picture={cover} />
      <h3>{href === null ? <span>{title}</span> : <ShellLink href={href}>{title}</ShellLink>}</h3>
      {href === null ? <p className={styles.gone}>no longer available</p> : null}
      <div className={styles.low}>
        {tone === null ? null : <StateBadge tone={tone} added={course.added} />}
        <span className={styles.fact} data-due={dueOf(course) !== undefined || undefined}>
          <Fact course={course} />
        </span>
      </div>
      {children}
    </li>
  );
}
