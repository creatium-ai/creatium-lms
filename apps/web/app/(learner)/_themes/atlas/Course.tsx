'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { ChevronRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { CourseNews } from '../../_announcements/CourseNews';
import { EarnedCertificate } from '../../_certificates/EarnedCertificate';
import type { LessonCalls } from '../../_course/calls';
import { Outcomes } from '../../_course/Outcomes';
import { AccessLine } from '../../_courses/AccessLine';
import { LocalDate } from '../../_courses/LocalDate';
import { longDay, nextItemOf, progressOf, type Course as CourseData } from '../../_learning/model';
import { Course as PaperCourse } from '../paper/Course';
import { Cover } from '../paper/Cover';
import { PHONE } from './CourseSearch';
import { Back } from './LessonBar';
import { Modules } from './Modules';
import styles from './course.module.css';

interface Props {
  course: CourseData;
}

function Progress({ course }: Props): JSX.Element {
  const { done, total } = progressOf(course);
  const { due, overdue, access, certificateAt, finishedOn, marked } = course;
  const added = marked ? 0 : total - done;
  return (
    <div className={styles.facts}>
      <p>
        {done} of {total} {total === 1 ? 'lesson' : 'lessons'}
        {due && `, due ${longDay(due)}`}
        {overdue && <strong> (Overdue)</strong>}
      </p>
      <AccessLine access={access ?? null} />
      {certificateAt !== null && <p>Certificate at {certificateAt}%</p>}
      {finishedOn && (
        <>
          <p>
            Completed <LocalDate iso={finishedOn} />
          </p>
          {added > 0 && (
            <p>
              {added === 1 ? '1 lesson was' : `${added} lessons were`} added since then. The course
              stays completed.
            </p>
          )}
          <EarnedCertificate courseId={course.id} />
        </>
      )}
    </div>
  );
}

function Details({ course }: Props): JSX.Element | null {
  const { summary, objectives, duration } = course;
  if (!summary && !objectives?.length && !duration) {
    return null;
  }
  return (
    <details className={styles.card}>
      <summary>
        What you will learn
        <ChevronRightIcon />
      </summary>
      {summary && <p>{summary}</p>}
      {duration && <p>{duration} in all</p>}
      <Outcomes objectives={objectives} />
    </details>
  );
}

export function Course({ course, back }: Props & { back?: LessonCalls['home'] }): JSX.Element {
  const phone = useMediaQuery(PHONE);
  if (!phone) {
    return <PaperCourse course={course} />;
  }
  const next = nextItemOf(course);
  const started = progressOf(course).done > 0 || next?.started;
  return (
    <div className={styles.course}>
      <Back {...back} />
      <CourseNews />
      <section aria-label="Course details">
        <Cover title={course.title} picture={course.cover} />
        <h1>{course.title}</h1>
        <Progress course={course} />
        {next && (
          <ShellLink className={styles.go} href={next.href}>
            {started ? 'Continue' : 'Start'}
          </ShellLink>
        )}
      </section>
      <Modules course={course} />
      <Details course={course} />
    </div>
  );
}
