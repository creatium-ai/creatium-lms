'use client';

import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { RetryButton } from '../../../admin/_ui/StateActions';
import { AccessLine } from '../../_courses/AccessLine';
import { addedText } from '../../_courses/course-row';
import type { CourseCard, LearnerHome } from '../../_home/model';
import { NextDay } from '../../_learning/LockReason';
import { coursePath, MY_COURSES_PATH, upskillPath } from '../../_ui/routes';
import { useCardTitle } from '../../_ui/useCardTitle';
import { CardPages } from './CardPages';
import { EmptyCard, NoCourses } from './parts';
import styles from './home.module.css';
import { Score } from './Score';
import ui from './ui.module.css';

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

interface CardProps {
  course: CourseCard;
  /** When its next lesson opens, while everything left to do is still closed. */
  opensAt?: string;
}

/** That access ended, or what it waits for: in the words of the page with all courses. */
function Fact({ course: { closed }, opensAt }: CardProps): JSX.Element | null {
  const words = opensAt ? <NextDay iso={opensAt} /> : null;
  return closed || words ? (
    <p className={styles.fact}>{closed ? <AccessLine access={closed} /> : words}</p>
  ) : null;
}

function Card({ course, opensAt }: CardProps): JSX.Element {
  // Nothing can be started or gone on with: its page tells what opens when.
  const action = opensAt ? 'Open' : ACTION[course.state];
  const name = useCardTitle<HTMLHeadingElement>(course.title);
  return (
    <li className={styles.card}>
      {name.onTitle(<h2 {...name.title}>{course.title}</h2>)}
      <CourseState course={course} />
      <Fact course={course} opensAt={opensAt} />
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

type HomeCoursesProps = Pick<
  LearnerHome,
  'active' | 'courses' | 'hasFinishedAll' | 'hasHistory' | 'hasOffers'
>;

function NoOpenCourses({ hasFinishedAll, hasHistory, hasOffers }: HomeCoursesProps): JSX.Element {
  if (!hasHistory && !hasFinishedAll) {
    return <NoCourses hasOffers={hasOffers} />;
  }
  const title = hasFinishedAll
    ? 'You have finished all your courses.'
    : 'No courses are open right now.';
  return (
    <EmptyCard icon="courses" title={title}>
      <ShellLink href={MY_COURSES_PATH} className={ui.button}>
        View my courses
      </ShellLink>
    </EmptyCard>
  );
}

/** The person's courses in the place of the skills, while no skills are connected. */
export function HomeCourses(props: HomeCoursesProps): JSX.Element {
  const { active, courses } = props;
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
        <NoOpenCourses {...props} />
      </div>
    );
  }
  // Only the lessons of the active course are read for the home.
  const cards = courses.map((course) => (
    <Card
      key={course.id}
      course={course}
      opensAt={course.id === active?.id ? active.opensAt : undefined}
    />
  ));
  return <CardPages label="Your courses" cards={cards} />;
}
