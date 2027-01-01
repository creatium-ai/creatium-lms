'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import type { JSX } from 'react';
import { PHONE } from './CourseSearch';
import { PhoneProgress } from './PhoneProgress';
import { LocalDate } from '../../_courses/LocalDate';
import type { CourseTotals, RecentCourse } from '../../_learning/model';
import { Stat } from '../_shared/analytics-parts';
import { FinishedByMonth } from '../_shared/CourseProgress';
import styles from './analytics.module.css';
import { timeText } from './board';
import { StateBadge } from './StateBadge';

/** Many courses record no time: then there is no card for it. */
function Numbers({ courses }: { courses: CourseTotals }): JSX.Element {
  const { finished, inProgress, notStarted, timeSpentSeconds } = courses;
  const time = timeText(timeSpentSeconds);
  return (
    <dl
      className={styles.stats}
      data-lead
      data-three={time === null || undefined}
      aria-label="Summary"
    >
      <Stat label="Completed">{finished}</Stat>
      <Stat label="In progress">{inProgress}</Stat>
      <Stat label="Not started">{notStarted}</Stat>
      {time === null ? null : <Stat label="Time spent">{time}</Stat>}
    </dl>
  );
}

function Recent({ recent }: { recent: readonly RecentCourse[] }): JSX.Element {
  return (
    <section className={styles.sessions}>
      <h2>Recent courses</h2>
      {recent.length === 0 ? <p>Courses you open show here.</p> : null}
      <ul>
        {recent.map(({ id, title, at, percent, added = 0 }) => (
          <li key={id}>
            <span className={styles.course}>
              <b>{title}</b>
              <small>
                <LocalDate iso={at} short />
              </small>
            </span>
            {percent === null ? (
              <StateBadge tone={added > 0 ? 'in_progress' : 'completed'} added={added} />
            ) : (
              <strong>{percent}%</strong>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What all the person's courses add up to, in the words and cards of the home. */
export function BoardProgress({ courses }: { courses: CourseTotals }): JSX.Element {
  if (useMediaQuery(PHONE)) {
    return <PhoneProgress courses={courses} />;
  }
  return (
    <>
      <Numbers courses={courses} />
      <div className={styles.two}>
        <FinishedByMonth courses={courses} title="Courses completed each month" />
        <Recent recent={courses.recent} />
      </div>
    </>
  );
}
