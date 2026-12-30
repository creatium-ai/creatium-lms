import type { JSX } from 'react';
import { RetryButton } from '../../../admin/_ui/StateActions';
import type { LearnerHome } from '../../_home/model';
import { EmptyCard } from './parts';
import styles from './home.module.css';
import { HomeCoach } from './HomeCoach';
import { HomeCourse } from './HomeCourse';
import { HomeFrame } from './HomeFrame';
import { HomeModules } from './HomeModules';
import { HomeOthers } from './HomeOthers';
import { HomeSkills } from './HomeSkills';
import { NoCourses } from './NoCourses';

/** The coach still has its row: only the courses are missing. */
function Unread({ talk }: { talk: JSX.Element | null }): JSX.Element {
  const card = (
    <div className={styles.none}>
      <EmptyCard icon="courses" title="Your courses could not load.">
        <RetryButton />
      </EmptyCard>
    </div>
  );
  return talk === null ? card : <HomeFrame course={card} modules={null} coach={talk} />;
}

/** The course with its modules beside it, and the coach below. */
function Main({ home }: { home: LearnerHome }): JSX.Element {
  const { active, coach, hasFinishedAll } = home;
  // One that is not connected yet has nothing to open, so it has no row.
  const talk = coach === null || coach.href === null ? null : <HomeCoach coach={coach} />;
  if (active === null) {
    return home.courses === null ? (
      <Unread talk={talk} />
    ) : (
      <NoCourses coach={coach} hasFinishedAll={hasFinishedAll} hasHistory={home.hasHistory} />
    );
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
      <HomeOthers home={home} />
      {home.skills.length === 0 ? null : <HomeSkills skills={home.skills} />}
    </>
  );
}
