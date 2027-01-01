'use client';

import type { MyCourse, MyCourseList } from '../../_api/my-course';
import { fetchCourses } from '../_client/learner-api';
import { useListPages, type PagedList } from './use-list-pages';

const COURSES: PagedList<MyCourse> = {
  read: (cursor) => fetchCourses(cursor),
  keyOf: ({ enrolmentId }) => enrolmentId,
};

/** The person's own courses shown so far, and the way to more of them. */
export const useCoursePages = (first: MyCourseList) => useListPages(first, COURSES);
