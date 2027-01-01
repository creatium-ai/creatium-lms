'use client';

import { LockIcon, PlayIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink, VisuallyHidden } from '../../../admin/_ui/parts';
import { ITEM_KIND_LABEL } from '../../_courses/course-row';
import { LockReason } from '../../_learning/LockReason';
import { isLocked, type CourseItem } from '../../_learning/model';
import styles from './course.module.css';

export interface RowData {
  item: CourseItem;
  /** Its place in the whole course. */
  number: number;
  /** The name of its module, on the first lesson of it. */
  module: string | null;
  /** The module to finish first, or null when it is open. */
  opensAfter: string | null;
  /** The person's access ended: nothing opens. */
  isClosed?: boolean;
  /** What the author wrote after it, on the last lesson of a module. */
  below?: string;
}

/** What opens it. A lesson that waits for another one says so under its name. */
function Way({ item, opensAfter, isClosed }: Omit<RowData, 'number' | 'module' | 'below'>) {
  if (isClosed || isLocked(item)) {
    return null;
  }
  return opensAfter !== null && !item.done ? (
    <span className={styles.note}>After {opensAfter}</span>
  ) : (
    <Go item={item} />
  );
}

const TALKS = [ITEM_KIND_LABEL.coach, ITEM_KIND_LABEL.roleplay];

function actionOf({ started, done }: CourseItem): string {
  if (done) {
    return 'Open';
  }
  return started ? 'Continue' : 'Start';
}

/** A coach or a roleplay has a round play button, anything else a white one with a word. */
function Go({ item }: { item: CourseItem }): JSX.Element {
  const action = actionOf(item);
  const isTalk = TALKS.some((kind) => item.kind.startsWith(kind));
  return (
    <ShellLink
      className={isTalk ? styles.play : styles.start}
      href={item.href}
      aria-label={`${action} ${item.title}${item.done ? ' again' : ''}`}
    >
      {isTalk ? <PlayIcon size={17} /> : action}
    </ShellLink>
  );
}

/** Under the name, which a long title beside it would leave no room. */
function LockedAfter({ item }: { item: CourseItem }): JSX.Element {
  return (
    <span className={styles.after}>
      {isLocked(item) ? (
        <>
          <LockIcon size={14} /> <VisuallyHidden>Locked. </VisuallyHidden>
        </>
      ) : null}
      <LockReason item={item} />
    </span>
  );
}

interface RowProps extends RowData {
  /** Show what the author wrote around it too. */
  withTexts: boolean;
}

/** One lesson: its number, its name, whether it is done, and what opens it. */
function Row({ item, number, ...way }: Omit<RowData, 'module' | 'below'>): JSX.Element {
  return (
    <div className={styles.row}>
      <span className={styles.number}>{number}</span>
      <span className={styles.title}>
        {item.title}
        {isLocked(item) || item.opensAt ? <LockedAfter item={item} /> : null}
      </span>
      {item.optional || item.done ? (
        <span className={styles.note}>
          {[item.optional && 'Optional', item.done && 'Done'].filter(Boolean).join(' · ')}
        </span>
      ) : null}
      <Way item={item} {...way} />
    </div>
  );
}

/** A lesson, under the name of its module when it is the first one, with the texts around it. */
export function CourseRow({ module, below, withTexts, ...row }: RowProps): JSX.Element {
  const above = row.item.textAbove;
  return (
    <li>
      {module === null ? null : <h2>{module}</h2>}
      {withTexts && above && <p className={styles.between}>{above}</p>}
      <Row {...row} />
      {withTexts && below && <p className={styles.between}>{below}</p>}
    </li>
  );
}
