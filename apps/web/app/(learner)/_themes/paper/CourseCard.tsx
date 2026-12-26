import type { JSX, ReactNode } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { useCardTitle } from '../../_ui/useCardTitle';
import { canPick } from '../../_courses/path-groups';
import type { CourseRow } from '../../_courses/course-row';
import { Cover } from './Cover';
import styles from './courses.module.css';
import type { Activity } from './list-parts';

interface CourseCardProps extends Activity {
  title: string;
  /** Null when it can no longer be opened. */
  href: string | null;
  /** Null while that part of the list is not read. */
  row: CourseRow | null;
  /** Its number in a learning path. */
  place?: number | null;
  /** The quiet line under the name. */
  children: ReactNode;
}

function MakeActive({ row, active, onMakeActive }: Activity & { row: CourseRow }) {
  if (row.key === active?.key) {
    return (
      <span className={styles.now} data-active>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m5.5 12.5 4.2 4.2 8.8-9.4" />
        </svg>
        <span>Active</span>
      </span>
    );
  }
  return !canPick(row) ? null : (
    <button
      type="button"
      className={styles.pick}
      aria-label={`Make active: ${row.title}`}
      onClick={() => onMakeActive(row)}
    >
      Make active
    </button>
  );
}

function Progress({ percent }: { percent: number }): JSX.Element {
  return (
    <div className={styles.progress}>
      <span className={styles.meter} aria-hidden="true">
        <i style={{ width: `${percent}%` }} />
      </span>
      <span>{percent}%</span>
    </div>
  );
}

/** A course of a learning path that is not in the list yet has the default picture. */
const Picture = ({ title, row }: Pick<CourseCardProps, 'title' | 'row'>): JSX.Element => (
  <Cover title={title} picture={row?.cover} />
);

/** A course: its picture, its name and one quiet line. All of it opens the course. */
export function CourseCard(props: CourseCardProps): JSX.Element {
  const { title, href, row, place, children, active, onMakeActive } = props;
  const isActive = row !== null && row.key === active?.key;
  const name = useCardTitle<HTMLElement>(title);
  const heading = name.onTitle(<b {...name.title}>{title}</b>);
  return (
    <li className={styles.card} data-course={row?.key} aria-current={isActive || undefined}>
      <Picture {...{ title, row }} />
      {place ? <span className={styles.place}>{place}</span> : null}
      <div className={styles.text}>
        {href === null
          ? heading
          : name.onLink(
              <ShellLink className={styles.open} href={href}>
                {heading}
              </ShellLink>,
            )}
        <div className={styles.facts}>
          <p className={styles.status}>{children}</p>
          {row === null || row.percent === null ? null : <Progress percent={row.percent} />}
        </div>
        {row === null ? null : <MakeActive {...{ row, active, onMakeActive }} />}
      </div>
    </li>
  );
}
