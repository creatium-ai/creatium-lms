import { CheckIcon, LockIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { LockReason } from '../../_learning/LockReason';
import { isLocked, type CourseItem } from '../../_learning/model';
import styles from './curriculum.module.css';

const MARK = 17;

interface LessonProps {
  item: CourseItem;
  isNext: boolean;
  opensAfter: string | null;
  /** The person's access ended: nothing is a link. */
  isClosed: boolean;
}

function actionOf({ item, isNext }: Pick<LessonProps, 'item' | 'isNext'>): string {
  if (item.started && !item.done) {
    return 'Continue';
  }
  return isNext ? 'Start' : 'Open';
}

/** The link lies over the whole line. What waits for another one, or has closed, has none. */
function LessonName({ item, isNext, opensAfter, isClosed }: LessonProps): JSX.Element {
  const waits = (opensAfter !== null && !item.done) || isLocked(item);
  if (isClosed || waits) {
    return <b>{item.title}</b>;
  }
  return (
    <ShellLink
      href={item.href}
      aria-label={`${actionOf({ item, isNext })} ${item.title}${item.done ? ' again' : ''}`}
      aria-current={isNext ? 'step' : undefined}
    >
      <b>{item.title}</b>
    </ShellLink>
  );
}

/** At the end of the line: done, or still locked. The same room is kept where it is neither. */
function Mark({ item }: Pick<LessonProps, 'item'>): JSX.Element {
  return (
    <span className={styles.mark} data-done={item.done || undefined}>
      {item.done ? (
        <>
          <CheckIcon size={MARK} />
          <VisuallyHidden>Done</VisuallyHidden>
        </>
      ) : null}
      {item.opensAfter && !item.done ? <LockIcon size={MARK} /> : null}
    </span>
  );
}

/** One lesson of a module, with what it waits for. */
export function Lesson(props: LessonProps): JSX.Element {
  const { item, isNext } = props;
  return (
    <li className={styles.lesson} data-next={isNext}>
      <span className={styles.name}>
        <LessonName {...props} />
        {item.optional && <small>Optional</small>}
        {item.opensAfter || item.opensAt ? (
          <small className={styles.waits}>
            {item.opensAfter ? <VisuallyHidden>Locked. </VisuallyHidden> : null}
            <LockReason item={item} />
          </small>
        ) : null}
      </span>
      <small className={styles.type}>{item.kind}</small>
      <Mark item={item} />
    </li>
  );
}
