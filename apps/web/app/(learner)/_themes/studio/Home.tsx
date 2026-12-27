import type { JSX } from 'react';
import type { Coach, LearnerHome } from '../../_home/model';
import { CardPages } from './CardPages';
import { TalkButton } from './parts';
import styles from './home.module.css';
import { HomeCourses } from './HomeCourses';
import { HomeFrame } from './HomeFrame';
import { SkillCard } from './SkillCard';

function CoachPanel({ coach }: { coach: Coach }): JSX.Element {
  return (
    <section className={styles.coach} aria-label="Your coach">
      {coach.image === null ? (
        <span className={styles.initial} aria-hidden="true">
          {coach.name.charAt(0)}
        </span>
      ) : (
        <img src={coach.image} alt={coach.name} />
      )}
      <TalkButton coach={coach} />
    </section>
  );
}

const countOf = ({ skills, courses }: LearnerHome): number =>
  skills.length || (courses?.length ?? 0);

/** The skills, or the courses while there are none. */
function Cards({ home }: { home: LearnerHome }): JSX.Element {
  const { skills, courses, hasFinishedAll, hasHistory } = home;
  if (skills.length === 0) {
    return (
      <HomeCourses courses={courses} hasFinishedAll={hasFinishedAll} hasHistory={hasHistory} />
    );
  }
  const cards = skills.map((skill) => <SkillCard key={skill.id} skill={skill} />);
  return <CardPages label="Your skills" cards={cards} />;
}

/**
 * The coach beside the cards. With no coach they take it all, and with no cards a word on why. The
 * coach has half the page here, so one that is not connected waits until there is something to open.
 */
export function Home({ home }: { home: LearnerHome }): JSX.Element {
  const coach = home.coach?.href ? home.coach : null;
  const count = countOf(home);
  const cards = <Cards home={home} />;
  return (
    <>
      <h1 className={styles.hidden}>Home</h1>
      {coach === null && count === 0 ? (
        cards
      ) : (
        <HomeFrame coach={coach === null ? null : <CoachPanel coach={coach} />} count={count}>
          {cards}
        </HomeFrame>
      )}
    </>
  );
}
