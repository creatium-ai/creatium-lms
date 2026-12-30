'use client';

import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { useKeptCourse } from '../../_courses/use-kept-course';
import type { LearnerHome } from '../../_home/model';
import { coursePath, MY_COURSES_PATH } from '../../_ui/routes';
import { BoardCard } from '../atlas/BoardCard';
import list from '../atlas/board-courses.module.css';
import styles from './home.module.css';

/** One row on a wide screen. */
const MOST = 4;

/** Their other courses, in one row below the one the home is open on. With one course: nothing. */
export function HomeOthers({ home }: { home: LearnerHome }): JSX.Element | null {
  const withCourse = useKeptCourse();
  const { active, courses, hasMore } = home;
  const others = active === null ? [] : (courses ?? []).filter(({ id }) => id !== active.id);
  if (others.length === 0) {
    return null;
  }
  return (
    <section className={styles.others} aria-labelledby="home-others">
      <div className={list.head}>
        <h2 id="home-others">Your other courses</h2>
        {hasMore || others.length > MOST ? (
          <ShellLink className={list.all} href={withCourse(MY_COURSES_PATH)}>
            See all
          </ShellLink>
        ) : null}
      </div>
      <ul className={list.cards} aria-labelledby="home-others">
        {others.slice(0, MOST).map((course) => (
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
    </section>
  );
}
