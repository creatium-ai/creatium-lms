'use client';

import type { JSX } from 'react';
import { CourseNews } from '../../_announcements/CourseNews';
import { Outcomes } from '../../_course/Outcomes';
import type { Course as CourseData } from '../../_learning/model';
import { CourseAbout } from './CourseAbout';
import { Curriculum } from './Curriculum';
import styles from './course.module.css';
import ui from './ui.module.css';

/** A course made of modules: its picture and what it is, then everything in it. */
export function Course({ course }: { course: CourseData }): JSX.Element {
  return (
    <div className={`${ui.pane} ${styles.course}`}>
      <CourseNews />
      <CourseAbout course={course} />
      <Outcomes objectives={course.objectives} />
      <Curriculum course={course} />
    </div>
  );
}
