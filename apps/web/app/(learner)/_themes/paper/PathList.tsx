import type { JSX } from 'react';
import { usePathExpansion } from '../_shared/use-path-expansion';
import type { PathGroup } from '../../_courses/path-groups';
import { Due } from './course-status';
import type { Activity, ListParts } from './list-parts';
import ui from './ui.module.css';

interface StandingProps {
  group: PathGroup;
  className: string | undefined;
}

function Standing({ group, className }: StandingProps): JSX.Element {
  const { done, total, due, isDone, isWhole } = group;
  return (
    <p className={className}>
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
  parts: ListParts;
}

function Path({ group, parts, ...activity }: PathProps): JSX.Element {
  const { id, title, steps } = group;
  const { styles, cards, shownFirst, Step } = parts;
  const activeAt = steps.findIndex(({ row }) => row !== null && row.key === activity.active?.key);
  const { list, expanded, showAll } = usePathExpansion();
  // The active course is never one of those left out.
  const shown = expanded || activeAt >= shownFirst ? steps : steps.slice(0, shownFirst);
  return (
    <section className={styles.group} aria-labelledby={`path-${id}`}>
      <div className={styles.groupHead}>
        <h2 id={`path-${id}`}>{title}</h2>
        <Standing group={group} className={styles.status} />
      </div>
      <ol ref={list} className={cards} aria-label={`Courses of ${title}, in order`}>
        {shown.map((step) => (
          <Step key={step.id} step={step} {...activity} />
        ))}
      </ol>
      {shown.length < steps.length ? (
        <div className={styles.more}>
          <button type="button" className={ui.button} onClick={showAll}>
            Show all {steps.length} in this path
          </button>
        </div>
      ) : null}
    </section>
  );
}

interface PathListProps extends Activity {
  groups: readonly PathGroup[];
  parts: ListParts;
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
