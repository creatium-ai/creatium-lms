'use client';

import type { JSX } from 'react';
import { CourseScreen } from '../paper/Courses';
import type { ListParts } from '../paper/list-parts';
import type { CoursesProps } from '../types';
import cards from './board-courses.module.css';
import { CourseFilters } from './CourseFilters';
import { CourseList, PathCourse } from './CourseList';
import styles from './courses.module.css';
import screen from './screen.module.css';
import { Welcome } from './Welcome';

const PARTS: ListParts = {
  styles,
  cards: cards.cards,
  shownFirst: 8,
  bySoonest: true,
  Filters: CourseFilters,
  List: CourseList,
  Step: PathCourse,
};

/** The list of Paper, as the cards of the home. */
export const Courses = (props: CoursesProps): JSX.Element => (
  <CourseScreen
    {...props}
    title="Courses"
    className={`${screen.screen} ${screen.courses}`}
    parts={PARTS}
    Empty={Welcome}
  />
);
