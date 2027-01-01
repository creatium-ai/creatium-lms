import { CheckIcon, LockIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import type { CourseItem } from '../../_learning/model';
import styles from './curriculum.module.css';
import { LessonIcon } from './LessonIcon';

const CHECK = 17;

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
  const waits = (opensAfter !== null || item.opensAfter !== undefined) && !item.done;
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

/** One lesson of a module, with what it waits for. */
export function Lesson(props: LessonProps): JSX.Element {
  const { item, isNext } = props;
  return (
    <li className={styles.lesson} data-next={isNext}>
      <span className={styles.kind}>
        {item.opensAfter ? <LockIcon size={CHECK} /> : <LessonIcon kind={item.kind} />}
      </span>
      <span className={styles.name}>
        <LessonName {...props} />
        <small>{item.kind}</small>
        {item.optional && (
          <small data-optional>
            <span> · </span>Optional
          </small>
        )}
        {item.opensAfter ? (
          <small className={styles.waits}>
            <VisuallyHidden>Locked. </VisuallyHidden>
            {item.condition ?? 'Opens after ' + item.opensAfter}
          </small>
        ) : null}
      </span>
      {item.done ? (
        <span className={styles.done}>
          <CheckIcon size={CHECK} />
          <VisuallyHidden>Done</VisuallyHidden>
        </span>
      ) : null}
    </li>
  );
}
