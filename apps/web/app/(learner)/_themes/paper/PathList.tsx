import { useState, type JSX } from 'react';
import { LocalDate } from '../../_courses/LocalDate';
import type { PathGroup, PathStep } from '../../_courses/path-groups';
import { CourseStatus, Due } from './course-status';
import { CourseCard, type Activity } from './CourseCard';
import styles from './courses.module.css';
import ui from './ui.module.css';

/** A path can hold fifty courses. The page starts with those that come next: two full rows. */
const SHOWN_FIRST = 6;

function StepStatus({ step: { row, completedAt } }: { step: PathStep }): JSX.Element | null {
  if (row !== null) {
    return <CourseStatus row={row} />;
  }
  return completedAt === null ? null : (
    <span>
      Completed <LocalDate iso={completedAt} />
    </span>
  );
}

function Standing({ group: { done, total, due, isDone, isWhole } }: { group: PathGroup }) {
  return (
    <p className={styles.status}>
      <span>
        {done} of {total} done
      </span>
      {due === null || isDone ? null : <Due due={due} />}
      {isWhole ? null : <span>some courses could not load</span>}
    </p>
  );
}

interface PathProps extends Activity {
  group: PathGroup;
}

function Path({ group, ...activity }: PathProps): JSX.Element {
  const { id, title, steps } = group;
  const activeAt = steps.findIndex(({ row }) => row !== null && row.key === activity.active?.key);
  const [askedAll, setAskedAll] = useState(false);
  // The active course is never one of those left out.
  const shown = askedAll || activeAt >= SHOWN_FIRST ? steps : steps.slice(0, SHOWN_FIRST);
  return (
    <section className={styles.group} aria-labelledby={`path-${id}`}>
      <div className={styles.groupHead}>
        <h2 id={`path-${id}`}>{title}</h2>
        <Standing group={group} />
      </div>
      <ol className={styles.cards} aria-label={`Courses of ${title}, in order`}>
        {shown.map((step) => (
          <CourseCard key={step.id} {...step} {...activity}>
            <StepStatus step={step} />
          </CourseCard>
        ))}
      </ol>
      {shown.length < steps.length ? (
        <div className={styles.more}>
          <button type="button" className={ui.button} onClick={() => setAskedAll(true)}>
            Show all {steps.length} in this path
          </button>
        </div>
      ) : null}
    </section>
  );
}

interface PathListProps extends Activity {
  groups: readonly PathGroup[];
}

/** The learning paths, most urgent first, each with its courses in the order to take them. */
export function PathList({ groups, ...activity }: PathListProps): JSX.Element {
  return (
    <>
      {groups.map((group) => (
        <Path key={group.id} group={group} {...activity} />
      ))}
    </>
  );
}
