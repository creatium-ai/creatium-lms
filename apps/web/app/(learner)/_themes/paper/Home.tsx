import type { JSX } from 'react';
import { RetryButton } from '../../../admin/_ui/StateActions';
import type { LearnerHome } from '../../_home/model';
import { EmptyCard, NoCourses } from './parts';
import styles from './home.module.css';
import { HomeCoach } from './HomeCoach';
import { HomeCourse } from './HomeCourse';
import { HomeFrame } from './HomeFrame';
import { HomeModules } from './HomeModules';
import { HomeSkills } from './HomeSkills';

/** A word on why there is no course. */
function NoCourse({ courses, hasFinishedAll }: LearnerHome): JSX.Element {
  if (courses === null) {
    return (
      <EmptyCard icon="courses" title="Your courses could not load.">
        <RetryButton />
      </EmptyCard>
    );
  }
  return hasFinishedAll ? (
    <EmptyCard icon="courses" title="You have finished all your courses." />
  ) : (
    <NoCourses />
  );
}

/** The course with its modules beside it, and the coach below. */
function Main({ home }: { home: LearnerHome }): JSX.Element {
  const { active, coach } = home;
  const talk = coach === null ? null : <HomeCoach coach={coach} />;
  if (active === null) {
    const none = (
      <div className={styles.none}>
        <NoCourse {...home} />
      </div>
    );
    return talk === null ? none : <HomeFrame course={none} modules={null} coach={talk} />;
  }
  const hasModules = active.modules === null || active.modules.length > 0;
  return (
    <HomeFrame
      course={<HomeCourse home={home} course={active} />}
      modules={hasModules ? <HomeModules key={active.id} course={active} /> : null}
      coach={talk}
    />
  );
}

/** One course at a time. The skills of the profile come after it, for the people who have them. */
export function Home({ home }: { home: LearnerHome }): JSX.Element {
  return (
    <>
      <h1 className={styles.hidden}>Home</h1>
      <Main home={home} />
      {home.skills.length === 0 ? null : <HomeSkills skills={home.skills} />}
    </>
  );
}
