'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { useState, type JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { HomeTotals, LearnerHome } from '../../_home/model';
import { coursePath, MY_COURSES_PATH } from '../../_ui/routes';
import { boardOf, MOST_CARDS, type BoardFilter } from './board';
import { BoardCard } from './BoardCard';
import styles from './board-courses.module.css';
import { CourseTabs } from './CourseTabs';
import { PHONE } from './CourseSearch';
import ui from '../paper/ui.module.css';

const ALL = 'all';
const CHOICES: readonly (readonly [BoardFilter, string])[] = [
  [ALL, 'All'],
  ['in_progress', 'In progress'],
  ['completed', 'Completed'],
];
const NOTHING: Readonly<Record<BoardFilter, string>> = {
  all: 'Nothing to do right now.',
  in_progress: 'Nothing in progress right now.',
  completed: 'Courses you finish show here.',
};

type TotalsProps = { totals: HomeTotals | null };
type BoardCoursesProps = Pick<LearnerHome, 'courses' | 'hasMore'> &
  TotalsProps & {
    /** The course the home is open on. */
    openId?: string;
  };

/** The way to all of them, with how many there are when that is known. */
function SeeAll({ totals }: TotalsProps): JSX.Element {
  const count = totals?.all ?? 0;
  return (
    <ShellLink className={styles.all} href={MY_COURSES_PATH}>
      {count > MOST_CARDS ? `See all ${count}` : 'See all'}
    </ShellLink>
  );
}

/** The person's courses, a page of them at most. The page with all courses has the rest. */
export function BoardCourses(props: BoardCoursesProps): JSX.Element {
  const phone = useMediaQuery(PHONE);
  const [choice, setChoice] = useState<BoardFilter>(ALL);
  const shown = phone ? ALL : choice;
  const all = props.courses ?? [];
  const courses = boardOf(all, shown, props.openId);
  const nothing = props.hasMore ? 'None among your latest courses.' : NOTHING[shown];
  return (
    <section className={styles.courses} aria-labelledby="home-courses">
      <div className={styles.head}>
        <h2 id="home-courses">Your courses</h2>
        <CourseTabs choices={CHOICES} shown={shown} onShow={setChoice} />
        {phone || props.hasMore || all.length > MOST_CARDS ? (
          <SeeAll totals={phone ? null : props.totals} />
        ) : null}
      </div>
      {courses.length === 0 ? (
        <p className={ui.empty} role="status">
          {nothing}
        </p>
      ) : (
        <ul className={styles.cards} aria-label="Your courses">
          {courses.slice(0, MOST_CARDS).map((course) => (
            <BoardCard
              key={course.id}
              course={{
                ...course,
                access: course.closed,
                href: course.closed === null ? null : coursePath(course.id),
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
