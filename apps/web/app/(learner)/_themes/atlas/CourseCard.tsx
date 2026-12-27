import type { JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { canPick } from '../../_courses/path-groups';
import type { CourseRow } from '../../_courses/course-row';
import type { PathDue } from '../../_courses/path-groups';
import { BoardCard, type CardCourse } from './BoardCard';
import styles from './courses.module.css';
import type { Activity } from '../paper/list-parts';

interface CourseCardProps extends Activity {
  /** By when it has to be done: its own date, as on the home. */
  due?: PathDue;
  title: string;
  /** Null when it can no longer be opened. */
  href: string | null;
  /** Null while that part of the list is not read. */
  row: CourseRow | null;
  /** Its number in a learning path. */
  place?: number | null;
  /** When it was done, for a course that is not in the list yet. */
  completedAt?: string | null;
}

const Pin = (): JSX.Element => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 4h6l-.8 6.2 3.3 3.3v1.5h-11v-1.5l3.3-3.3zM12 15v5.5" />
  </svg>
);

type MakeActiveProps = Pick<Activity, 'active' | 'onMakeActive'> & { row: CourseRow };

/** Which course the home opens on: a small pin on the picture. */
function MakeActive({ row, active, onMakeActive }: MakeActiveProps): JSX.Element | null {
  if (row.key === active?.key) {
    return (
      <span className={styles.now} title="Active">
        <Pin />
        <VisuallyHidden>Active</VisuallyHidden>
      </span>
    );
  }
  return !canPick(row) ? null : (
    <button
      type="button"
      className={styles.pick}
      title="Make active"
      aria-label={`Make active: ${row.title}`}
      onClick={() => onMakeActive(row)}
    >
      <Pin />
    </button>
  );
}

/** A course of a learning path that is not in the list yet has only what the path says of it. */
function shownOf({ title, href, row, completedAt, due }: CourseCardProps): CardCourse {
  if (row === null) {
    const isDone = typeof completedAt === 'string';
    const state = isDone ? 'completed' : null;
    return { title, href, state, percent: null, completedAt: completedAt ?? undefined };
  }
  const { cover, state, percent, added } = row;
  const done = state === 'completed' ? (row.completedAt ?? undefined) : undefined;
  return { title, href, cover, state, percent, added, due, completedAt: done, access: row.access };
}

/** The card of the home, with its place in a learning path and the way to make it the active one. */
export function CourseCard(props: CourseCardProps): JSX.Element {
  const { row, place, active, onMakeActive } = props;
  const isActive = row !== null && row.key === active?.key;
  return (
    <BoardCard course={shownOf(props)} id={row?.key} isActive={isActive} hasEveryDay>
      {place ? <span className={styles.place}>{place}</span> : null}
      {row === null ? null : <MakeActive {...{ row, active, onMakeActive }} />}
    </BoardCard>
  );
}
