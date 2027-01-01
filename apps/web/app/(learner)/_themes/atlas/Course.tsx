'use client';

import useMediaQuery from '@mui/material/useMediaQuery';
import { ChevronRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { CourseNews } from '../../_announcements/CourseNews';
import { CourseAward } from '../../_certificates/CourseAward';
import type { LessonCalls } from '../../_course/calls';
import { Outcomes } from '../../_course/Outcomes';
import { YourGroups } from '../../_course/YourGroups';
import { AccessLine } from '../../_courses/AccessLine';
import { LocalDate } from '../../_courses/LocalDate';
import { NextOpening } from '../../_learning/LockReason';
import { lessonsText } from '../../_learning/lessons-text';
import {
  longDay,
  isBegun,
  nextItemOf,
  progressOf,
  type Course as CourseData,
} from '../../_learning/model';
import { Course as PaperCourse } from '../paper/Course';
import { RequiredLessonsLeft } from '../paper/CourseAbout';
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
  return (
    <div className={styles.facts}>
      <p>
        {done} of {lessonsText(total, course.modules)}
        {due && `, due ${longDay(due)}`}
        {overdue && <strong> (Overdue)</strong>}
      </p>
      <AccessLine access={access ?? null} />
      <YourGroups groups={course.groups} />
      {certificateAt !== null && <p>Certificate at {certificateAt}%</p>}
      {finishedOn && (
        <>
          <p>
            Completed <LocalDate iso={finishedOn} />
          </p>
          {!marked && <RequiredLessonsLeft count={total - done} />}
        </>
      )}
      <CourseAward course={course} />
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
  return (
    <div className={styles.course}>
      <Back {...back} />
      <CourseNews />
      <section aria-label="Course details">
        <Cover title={course.title} picture={course.cover} />
        <h1>{course.title}</h1>
        <Progress course={course} />
        {next ? (
          <ShellLink className={styles.go} href={next.href}>
            {isBegun(course) ? 'Continue' : 'Start'}
          </ShellLink>
        ) : (
          <NextOpening course={course} />
        )}
      </section>
      <Modules course={course} />
      <Details course={course} />
    </div>
  );
}
