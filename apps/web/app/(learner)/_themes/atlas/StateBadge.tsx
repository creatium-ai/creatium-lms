import type { JSX } from 'react';
import { addedText } from '../../_courses/course-row';
import type { CourseCard } from '../../_home/model';
import styles from './board-courses.module.css';

export type Tone = 'late' | CourseCard['state'];

const LABEL: Readonly<Record<Tone, string>> = {
  late: 'Overdue',
  in_progress: 'In progress',
  not_started: 'Not started',
  completed: 'Completed',
};

interface StateBadgeProps {
  tone: Tone;
  /** Lessons added since they finished it: that says more than how far it is now. */
  added?: number;
}

/** How a course is doing, in a word or two. */
export function StateBadge({ tone, added = 0 }: StateBadgeProps): JSX.Element {
  return (
    <span className={styles.state} data-state={tone}>
      {tone === 'completed' ? (
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m5.5 12.5 4.2 4.2 9-9.5" />
        </svg>
      ) : null}
      {added > 0 ? addedText(added) : LABEL[tone]}
    </span>
  );
}
