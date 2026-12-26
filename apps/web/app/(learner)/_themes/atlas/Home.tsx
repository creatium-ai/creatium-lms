import type { JSX } from 'react';
import { RetryButton } from '../../../admin/_ui/StateActions';
import type { LearnerHome } from '../../_home/model';
import board from './board.module.css';
import { BoardCourse } from './BoardCourse';
import { BoardCourses } from './BoardCourses';
import { BoardNumbers } from './BoardNumbers';
import styles from '../paper/home.module.css';
import { HomeSkills } from '../paper/HomeSkills';
import { NoCourses } from '../paper/NoCourses';
import { EmptyCard } from '../paper/parts';

/** The course to go on with and the numbers beside it, then all the courses. */
function Main({ home }: { home: LearnerHome }): JSX.Element {
  const { active, coach, courses, hasFinishedAll, hasMore, totals = null } = home;
  if (courses === null) {
    return (
      <div className={styles.none}>
        <EmptyCard icon="courses" title="Your courses could not load.">
          <RetryButton />
        </EmptyCard>
      </div>
    );
  }
  if (active === null) {
    return (
      <>
        <NoCourses coach={coach} hasFinishedAll={hasFinishedAll} hasHistory={home.hasHistory} />
        {courses.length > 0 ? (
          <BoardCourses courses={courses} hasMore={hasMore} totals={totals} />
        ) : null}
      </>
    );
  }
  return (
    <>
      <div className={board.top}>
        <BoardCourse course={active} hasFinishedAll={hasFinishedAll} />
        <BoardNumbers totals={totals} />
      </div>
      <BoardCourses courses={courses} hasMore={hasMore} totals={totals} openId={active.id} />
    </>
  );
}

/** The skills of the profile come last, for the people who have them. */
export function Home({ home }: { home: LearnerHome }): JSX.Element {
  return (
    <>
      <h1 className={styles.hidden}>Home</h1>
      <Main home={home} />
      {home.skills.length === 0 ? null : <HomeSkills skills={home.skills} />}
    </>
  );
}
