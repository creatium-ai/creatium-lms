import type { JSX } from 'react';
import { addedText } from '../../_courses/course-row';
import { LocalDate } from '../../_courses/LocalDate';
import type { CourseTotals, RecentCourse } from '../../_learning/model';
import { Chart, NoFigure, Stat } from './analytics-parts';
import { useLook } from './look';

const MINUTE = 60;

/** Only videos and packages record time, so none at all is a dash rather than a zero. */
function TimeSpent({ seconds }: { seconds: number }): JSX.Element {
  if (seconds <= 0) {
    return <NoFigure why="No time recorded yet" />;
  }
  const minutes = Math.floor(seconds / MINUTE);
  const hours = Math.floor(minutes / MINUTE);
  return (
    <>
      {hours === 0 ? null : (
        <>
          {hours}
          <small>h</small>{' '}
        </>
      )}
      {minutes === 0 ? '<1' : minutes % MINUTE}
      <small>min</small>
    </>
  );
}

interface FinishedByMonthProps {
  courses: CourseTotals;
  title: string;
}

export function FinishedByMonth({ courses, title }: FinishedByMonthProps): JSX.Element {
  const { analytics: styles, hasBars } = useLook();
  const points = courses.months.map(({ id, label, finished }) => ({ id, label, value: finished }));
  // Even, so the mark halfway up is a whole number of courses too.
  const top = Math.max(1, Math.ceil(Math.max(...points.map(({ value }) => value)) / 2)) * 2;
  return (
    <section className={styles.panel}>
      <h2>{title}</h2>
      {courses.finished === 0 && points.every(({ value }) => value === 0) ? (
        <p>Finish a course to see it here.</p>
      ) : (
        <Chart points={points} top={top} kind={hasBars ? 'bars' : 'line'} />
      )}
    </section>
  );
}

/** Lessons added since they completed it say more than that it was done. */
function farText(percent: number | null, added = 0): string {
  if (percent !== null) {
    return `${percent}%`;
  }
  return added > 0 ? addedText(added) : 'Done';
}

function Recent({ recent }: { recent: readonly RecentCourse[] }): JSX.Element {
  const { analytics: styles, ui, hasBars } = useLook();
  return (
    <section className={styles.sessions}>
      <h2>Recent courses</h2>
      {recent.length === 0 ? <p>Courses you open show here.</p> : null}
      <ul>
        {recent.map(({ id, title, at, percent, added }) => (
          <li key={id}>
            <span className={ui.text}>
              <b>{title}</b>
              <span>
                <LocalDate iso={at} short />
              </span>
            </span>
            <strong>{farText(percent, added)}</strong>
            {percent === null || !hasBars ? null : (
              <span className={styles.meter} aria-hidden="true">
                <i style={{ width: `${percent}%` }} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Totals({ courses }: { courses: CourseTotals }): JSX.Element {
  const { analytics: styles } = useLook();
  const { finished, inProgress, notStarted, timeSpentSeconds } = courses;
  return (
    <>
      <dl className={styles.stats} aria-label="Summary">
        <Stat label="Finished">{finished}</Stat>
        <Stat label="In progress">{inProgress}</Stat>
        <Stat label="Not started">{notStarted}</Stat>
        <Stat label="Time spent">
          <TimeSpent seconds={timeSpentSeconds} />
        </Stat>
      </dl>
      <div className={styles.two}>
        <FinishedByMonth courses={courses} title="Courses finished each month" />
        <Recent recent={courses.recent} />
      </div>
    </>
  );
}

/** What all the person's courses add up to. A theme can draw the figures its own way. */
export function CourseProgress({ courses }: { courses: CourseTotals }): JSX.Element {
  const { analytics: styles, CourseFigures = Totals } = useLook();
  const { finished, inProgress, notStarted } = courses;
  if (finished + inProgress + notStarted === 0) {
    return (
      <section className={`${styles.panel} ${styles.none}`}>
        <h2>No courses yet</h2>
        <p>Your progress shows here once you have a course.</p>
      </section>
    );
  }
  return <CourseFigures courses={courses} />;
}
