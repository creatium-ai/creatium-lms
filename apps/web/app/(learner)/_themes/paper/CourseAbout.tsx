import type { JSX, ReactNode } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { AccessLine } from '../../_courses/AccessLine';
import { DueDay } from '../../_courses/DueDay';
import { LocalDate } from '../../_courses/LocalDate';
import { nextItemOf, progressOf, type Course } from '../../_learning/model';
import { CourseAward } from '../../_certificates/CourseAward';
import { Cover } from './Cover';
import styles from './course.module.css';
import ui from './ui.module.css';

const lessonsText = (count: number): string => (count === 1 ? '1 lesson' : `${count} lessons`);

function Lessons({ course }: { course: Course }): JSX.Element {
  const { done, total } = progressOf(course);
  return done === 0 ? (
    <li>{lessonsText(total)}</li>
  ) : (
    <li>
      {done} of {lessonsText(total)} done
    </li>
  );
}

function Facts({ course }: { course: Course }): JSX.Element {
  const { modules, duration, due, overdue = false, certificateAt } = course;
  const others: ReactNode[] = [
    duration ? `${duration} in all` : null,
    due === null ? null : <DueDay due={{ at: due, overdue }} />,
    course.access ? <AccessLine access={course.access} /> : null,
    certificateAt === null ? null : `Certificate at ${certificateAt}%`,
  ].filter(Boolean);
  return (
    <ul className={styles.facts}>
      <li className={styles.wide}>
        {modules.length} {modules.length === 1 ? 'module' : 'modules'}
      </li>
      <Lessons course={course} />
      {others.map((fact, index) => (
        <li key={index}>{fact}</li>
      ))}
    </ul>
  );
}

/** Only once it is started, and no longer once it is finished. */
function Progress({ course }: { course: Course }): JSX.Element | null {
  const { percent } = progressOf(course);
  return percent === 0 || course.finishedOn !== null ? null : (
    <p className={styles.progress}>
      <span className={styles.meter} aria-hidden="true">
        <i style={{ width: `${percent}%` }} />
      </span>
      {percent}%
    </p>
  );
}

/** Completed is completed: what was added since then is there to open, not to catch up on. */
function Finished({ course }: { course: Course }): JSX.Element | null {
  const { finishedOn, renewing } = course;
  const certificate = <CourseAward course={course} />;
  if (finishedOn === null) {
    return renewing ? <div className={styles.finished}>{certificate}</div> : null;
  }
  const { done, total } = progressOf(course);
  const added = course.marked ? 0 : total - done;
  return (
    <div className={styles.finished}>
      <p>
        Completed <LocalDate iso={finishedOn} />
      </p>
      {added === 0 ? null : (
        <p>
          {added === 1 ? '1 lesson was' : `${added} lessons were`} added since then. The course
          stays completed.
        </p>
      )}
      {certificate}
    </div>
  );
}

function Go({ course }: { course: Course }): JSX.Element | null {
  const next = nextItemOf(course);
  if (next === undefined) {
    return null;
  }
  const isNew = progressOf(course).done === 0 && !next.started;
  return (
    <div className={styles.go}>
      <ShellLink className={ui.button} data-solid href={next.href}>
        {isNew ? 'Start' : 'Continue'}
      </ShellLink>
      <span className={styles.wide}>Next: {next.title}</span>
    </div>
  );
}

/** On a phone what the course is about waits behind a small arrow, so the lessons come first. */
function About({ summary }: { summary: string }): JSX.Element {
  return (
    <details className={styles.about}>
      <summary>
        About
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <p>{summary}</p>
    </details>
  );
}

/** The course's picture with its name, the facts and the one thing to do next. */
export function CourseAbout({ course }: { course: Course }): JSX.Element {
  const { title, summary, cover } = course;
  return (
    <section aria-label="Course details">
      <div className={styles.hero}>
        <Cover title={title} picture={cover} />
        <div className={styles.words}>
          <h1 className={ui.title}>{title}</h1>
          {summary ? <p className={`${styles.summary} ${styles.wide}`}>{summary}</p> : null}
          <Facts course={course} />
          <Finished course={course} />
          <Progress course={course} />
          <Go course={course} />
        </div>
      </div>
      {summary ? <About summary={summary} /> : null}
    </section>
  );
}
