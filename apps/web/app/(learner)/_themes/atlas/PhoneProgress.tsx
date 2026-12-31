import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { addedText } from '../../_courses/course-row';
import { LocalDate } from '../../_courses/LocalDate';
import type { CourseTotals, RecentCourse } from '../../_learning/model';
import { coursePath } from '../../_ui/routes';
import { Stat } from '../_shared/analytics-parts';
import { FinishedByMonth } from '../_shared/CourseProgress';
import { Cover } from '../paper/Cover';
import { timeText } from './board';
import { Disclosure } from './Disclosure';
import glass from './disclosure.module.css';
import styles from './progress.module.css';

type Props = { courses: CourseTotals };

function CourseRow({ id, title, percent, added }: RecentCourse): JSX.Element {
  const status = added ? addedText(added) : 'Completed';
  return (
    <li>
      <ShellLink href={coursePath(id)}>
        <Cover title={title} />
        <span>
          {title}
          {percent !== null && (
            <span className={styles.track} aria-hidden="true">
              <i style={{ width: `${percent}%` }} />
            </span>
          )}
        </span>
        <span>{percent === null ? status : `${percent}%`}</span>
      </ShellLink>
    </li>
  );
}

function History({ courses }: Props): JSX.Element {
  const time = timeText(courses.timeSpentSeconds);
  return (
    <div className={`${glass.card} ${styles.history}`}>
      <Disclosure label="Finished by month">
        <FinishedByMonth courses={courses} title="Courses completed each month" />
        {time && <p>Time spent: {time}</p>}
        {courses.recent.length > 0 && (
          <section>
            <h2>Recent activity</h2>
            <ul>
              {courses.recent.map(({ id, title, at }) => (
                <li key={id}>
                  {title} <LocalDate iso={at} short />
                </li>
              ))}
            </ul>
          </section>
        )}
      </Disclosure>
    </div>
  );
}

export function PhoneProgress({ courses }: Props): JSX.Element {
  return (
    <>
      <dl className={styles.summary} aria-label="Summary">
        <Stat label="Done">{courses.finished}</Stat>
        <Stat label="Started">{courses.inProgress}</Stat>
        <Stat label="To start">{courses.notStarted}</Stat>
      </dl>
      <section className={styles.courses}>
        <h2>Recent courses</h2>
        <div className={glass.card}>
          {courses.recent.length === 0 ? (
            <p>Courses you open show here.</p>
          ) : (
            <ul>
              {courses.recent.map((course) => (
                <CourseRow key={course.id} {...course} />
              ))}
            </ul>
          )}
        </div>
      </section>
      <History courses={courses} />
    </>
  );
}
