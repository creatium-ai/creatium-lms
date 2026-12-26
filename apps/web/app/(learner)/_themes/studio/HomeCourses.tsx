'use client';

import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { RetryButton } from '../../../admin/_ui/StateActions';
import { AccessLine } from '../../_courses/AccessLine';
import { addedText } from '../../_courses/course-row';
import type { CourseCard } from '../../_home/model';
import { coursePath, upskillPath } from '../../_ui/routes';
import { useCardTitle } from '../../_ui/useCardTitle';
import { CardPages } from './CardPages';
import { EmptyCard, NoCourses } from './parts';
import styles from './home.module.css';
import { Score } from './Score';

const STATE: Readonly<Record<CourseCard['state'], string>> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
};

const ACTION: Readonly<Record<CourseCard['state'], string>> = {
  not_started: 'Start',
  in_progress: 'Continue',
  completed: 'Open',
};

function CourseState({ course }: { course: CourseCard }): JSX.Element {
  return (
    <span
      className={styles.dot}
      data-level={course.state}
      role="img"
      aria-label={course.added ? addedText(course.added) : STATE[course.state]}
    />
  );
}

/** In the words of the page with all courses. */
const Ended = ({ closed }: Pick<CourseCard, 'closed'>): JSX.Element | null =>
  closed ? (
    <p className={styles.ended}>
      <AccessLine access={closed} />
    </p>
  ) : null;

function Card({ course }: { course: CourseCard }): JSX.Element {
  const action = ACTION[course.state];
  const name = useCardTitle<HTMLHeadingElement>(course.title);
  return (
    <li className={styles.card}>
      {name.onTitle(<h2 {...name.title}>{course.title}</h2>)}
      <CourseState course={course} />
      <Ended closed={course.closed} />
      <Score score={course.percent} none="Not started yet" />
      <div className={styles.actions}>
        {course.closed === null ? (
          <span>No longer available</span>
        ) : (
          name.onLink(
            <ShellLink
              className={styles.upskill}
              href={coursePath(course.id)}
              aria-label={`${action} ${course.title}`}
            >
              {action}
            </ShellLink>,
          )
        )}
        {course.closed !== undefined
          ? null
          : name.onLink(
              <ShellLink
                className={styles.upskill}
                href={upskillPath(course.id)}
                aria-label={`Upskill in ${course.title}`}
              >
                Upskill
              </ShellLink>,
            )}
      </div>
    </li>
  );
}

interface HomeCoursesProps {
  courses: readonly CourseCard[] | null;
  hasFinishedAll: boolean;
}

/** The person's courses in the place of the skills, while no skills are connected. */
export function HomeCourses({ courses, hasFinishedAll }: HomeCoursesProps): JSX.Element {
  if (courses === null) {
    return (
      <div className={styles.none}>
        <EmptyCard icon="courses" title="Your courses could not load.">
          <RetryButton />
        </EmptyCard>
      </div>
    );
  }
  if (courses.length === 0) {
    return (
      <div className={styles.none}>
        {hasFinishedAll ? (
          <EmptyCard icon="courses" title="You have finished all your courses." />
        ) : (
          <NoCourses />
        )}
      </div>
    );
  }
  const cards = courses.map((course) => <Card key={course.id} course={course} />);
  return <CardPages label="Your courses" cards={cards} />;
}
