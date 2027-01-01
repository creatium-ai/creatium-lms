import 'server-only';
import {
  CourseGrading,
  Gradebook,
  MyCourseGrades,
  type ChangeCourseGrades,
} from '@open-lms/contracts';
import { callAdminApi } from './admin-call';
import { callApi } from './call';
import { callApiFile } from './call-file';

const id = encodeURIComponent;
const settingsOf = (courseId: string) => `/courses/${id(courseId)}/grade-settings`;
const bookOf = (courseId: string) => `/progress/courses/${id(courseId)}/gradebook`;

export const fetchGradeSettings = (courseId: string) =>
  callAdminApi({ path: settingsOf(courseId), shape: CourseGrading });

export const saveGradeSettings = (courseId: string, body: ChangeCourseGrades) =>
  callAdminApi({ path: settingsOf(courseId), method: 'PUT', body, shape: CourseGrading });

export const fetchGradebook = (courseId: string, query: string) =>
  callAdminApi({ path: `${bookOf(courseId)}?${query}`, shape: Gradebook });

export const fetchGradebookCsv = (courseId: string) =>
  callApiFile({ method: 'GET', path: `${bookOf(courseId)}/export` });

/** The learner's own grades in one course. */
export const fetchMyGrades = (courseId: string) =>
  callApi({ method: 'GET', path: `/me/courses/${id(courseId)}/grades`, shape: MyCourseGrades });
