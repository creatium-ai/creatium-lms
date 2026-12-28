import 'server-only';
import {
  CourseProgress,
  LessonReport,
  DeletedCourse,
  EnrolledByHand,
  Enrolment,
  LessonHistory,
  RenamedCategory,
  ReportCourseList,
  type CourseContentInput,
  type CreateCourseBody,
  type ChangeEnrolmentBody,
  type LearnersFileQuery,
  type OwnDueDate,
  type RenameCategoryBody,
  type UpdateCourseBody,
} from '@open-lms/contracts';
import { cache } from 'react';
import { callAdminApi, telling, type ApiResult, type ApiSession, type Told } from './admin-call';
import type { ApiResult as AnswerOf } from './call';
import { callApiFile } from './call-file';
import { CategoryPage, Course, CoursePage } from './course-shape';

const COURSES = '/courses';
const one = (id: string): string => `${COURSES}/${encodeURIComponent(id)}`;
const enrolmentOf = (courseId: string, userId: string): string =>
  `${one(courseId)}/enrolments/${encodeURIComponent(userId)}`;

/** One page of courses. `query` is the API's own query string (see the list state). */
export const fetchCourses = (query: string, session?: ApiSession): Promise<ApiResult<CoursePage>> =>
  callAdminApi({ path: `${COURSES}?${query}`, shape: CoursePage }, session);

/**
 * Every category in use with its first courses. Null when it could not be read. `single` keeps the
 * courses that open one thing of their own, or only the others.
 */
export const loadCourseCategories = cache(
  async (single?: boolean): Promise<CategoryPage['items'] | null> => {
    const path = `/course-categories${single === undefined ? '' : `?single=${single}`}`;
    const answer = await callAdminApi({ path, shape: CategoryPage });
    return answer.ok ? answer.data.items : null;
  },
);

/** Another name for a category on all its courses. A 409 says that it is in use, without `merge`. */
export const renameCourseCategory = (
  body: RenameCategoryBody,
  session?: ApiSession,
): Promise<ApiResult<RenamedCategory>> =>
  callAdminApi(
    { method: 'PATCH', path: '/course-categories', body, shape: RenamedCategory },
    session,
  );

/** The names in use, to offer them in the course form. */
export const loadCategoryNames = async (): Promise<string[]> =>
  ((await loadCourseCategories()) ?? []).flatMap(({ category }) => category ?? []);

export const fetchCourse = (id: string, session?: ApiSession): Promise<ApiResult<Course>> =>
  callAdminApi({ path: one(id), shape: Course }, session);

/** One course for the current request. React caches it, so a page and its title ask once. */
export const loadCourse = cache((id: string): Promise<ApiResult<Course>> => fetchCourse(id));

export const createCourse = (
  body: CreateCourseBody,
  session?: ApiSession,
): Promise<ApiResult<Course>> =>
  callAdminApi({ method: 'POST', path: COURSES, body, shape: Course }, session);

/** The one sample course of the organisation, made the first time it is asked for. */
export const addSample = (session?: ApiSession): Promise<ApiResult<Course>> =>
  callAdminApi({ method: 'POST', path: `${COURSES}/sample`, shape: Course }, session);

/**
 * A draft with all that is in the course, and nothing of its learners.
 * Asked again with the same `key`, the API answers with the copy it already made.
 */
export const copyCourse = (
  id: string,
  key?: string,
  session?: ApiSession,
): Promise<ApiResult<Course>> => {
  const body = key === undefined ? undefined : { key };
  return callAdminApi({ method: 'POST', path: `${one(id)}/copy`, body, shape: Course }, session);
};

export const updateCourse = (
  id: string,
  changes: UpdateCourseBody,
  session?: ApiSession,
): Promise<ApiResult<Course>> =>
  callAdminApi({ method: 'PATCH', path: one(id), body: changes, shape: Course }, session);

/** `tools_off`: this server opens no outside tools, so nothing was saved. */
type ToolSaved = Promise<Told<Course, 'tools_off'>>;
const LTI_OFF = 'lti_unavailable';

/** Adds a course that is an outside tool as a whole. */
export const createToolCourse = (body: CreateCourseBody, session?: ApiSession): ToolSaved =>
  telling({ method: 'POST', path: COURSES, body, shape: Course }, LTI_OFF, 'tools_off', session);

/** Lets a course open another outside tool, or another link in it. */
export const changeCourseTool = (
  id: string,
  content: CourseContentInput,
  session?: ApiSession,
): ToolSaved => {
  const body = { content };
  return telling(
    { method: 'PATCH', path: one(id), body, shape: Course },
    LTI_OFF,
    'tools_off',
    session,
  );
};

export const setCoursePublished = (
  id: string,
  published: boolean,
  /** The revision of the modules that was looked at. Publishing another one is refused. */
  revision?: number,
  session?: ApiSession,
): Promise<Told<Course, 'modules_changed'>> =>
  telling(
    {
      method: 'POST',
      path: `${one(id)}/${published ? 'publish' : 'unpublish'}`,
      body: published && revision !== undefined ? { revision } : undefined,
      shape: Course,
    },
    'modules_changed',
    'modules_changed',
    session,
  );

/**
 * Deletes a course for good. The API refuses (409) when anyone is or was ever enrolled in it, and,
 * at `wasPublished`, when it was seen as a draft and is published by now.
 */
export const deleteCourse = (
  id: string,
  wasPublished: boolean,
  session?: ApiSession,
): Promise<ApiResult<DeletedCourse>> =>
  callAdminApi(
    { method: 'DELETE', path: `${one(id)}?wasPublished=${wasPublished}`, shape: DeletedCourse },
    session,
  );

/**
 * Enrols one person. Asking again for someone already enrolled changes nothing but the due date,
 * and that only when one is given.
 */
export const enrolPerson = (
  courseId: string,
  userId: string,
  due?: OwnDueDate,
  session?: ApiSession,
): Promise<ApiResult<EnrolledByHand>> =>
  callAdminApi(
    {
      method: 'PUT',
      path: enrolmentOf(courseId, userId),
      shape: EnrolledByHand,
      ...(due ? { body: { due } } : {}),
    },
    session,
  );

/** Another due date or day access ends, or none, for one person. */
export const changeEnrolment = (
  courseId: string,
  userId: string,
  body: ChangeEnrolmentBody,
  session?: ApiSession,
): Promise<ApiResult<Enrolment>> =>
  callAdminApi(
    { method: 'PATCH', path: enrolmentOf(courseId, userId), body, shape: Enrolment },
    session,
  );

/** Another due date, or none, for one person enrolled by hand. Refused if `was` is not theirs now. */
export const changeOwnDue = (
  courseId: string,
  userId: string,
  due: OwnDueDate,
  was: OwnDueDate,
  session?: ApiSession,
): Promise<ApiResult<Enrolment>> => {
  const body = { due, dueWas: was };
  return callAdminApi(
    { method: 'PATCH', path: enrolmentOf(courseId, userId), body, shape: Enrolment },
    session,
  );
};

/** Takes the course away from one person. What they did stays recorded. */
export const removeEnrolment = (
  courseId: string,
  userId: string,
  session?: ApiSession,
): Promise<ApiResult<Enrolment>> =>
  callAdminApi(
    { method: 'DELETE', path: enrolmentOf(courseId, userId), shape: Enrolment },
    session,
  );

/** The courses a progress reader may report on: id, title and published only. */
export const fetchReportCourses = (
  query: string,
  session?: ApiSession,
): Promise<ApiResult<ReportCourseList>> =>
  callAdminApi({ path: `/progress${COURSES}?${query}`, shape: ReportCourseList }, session);

/** Everyone ever enrolled in a course, oldest first, with how far they are. */
export const fetchCourseLearners = (
  id: string,
  query: string,
  session?: ApiSession,
): Promise<ApiResult<CourseProgress>> =>
  callAdminApi({ path: `/progress${one(id)}/learners?${query}`, shape: CourseProgress }, session);

export const fetchLessonHistory = (
  courseId: string,
  userId: string,
  session?: ApiSession,
): Promise<ApiResult<LessonHistory>> =>
  callAdminApi(
    {
      path: `/progress${one(courseId)}/learners/${encodeURIComponent(userId)}/lessons`,
      shape: LessonHistory,
    },
    session,
  );

/** The same filters as the people list, across all pages. */
export async function fetchLessonReport(
  id: string,
  filters: Omit<LearnersFileQuery, 'fields'>,
  session?: ApiSession,
): Promise<LessonReport | null> {
  const query = new URLSearchParams({ ...filters });
  const path = `/progress${one(id)}/lessons?${query}`;
  const answer = await callAdminApi({ path, shape: LessonReport }, session);
  return answer.ok ? answer.data : null;
}

/** The same people as a CSV file, narrowed by the list's own filters. */
export const fetchLearnersCsv = (
  id: string,
  { fields, ...filters }: LearnersFileQuery,
): Promise<AnswerOf<ArrayBuffer>> =>
  callApiFile({
    method: 'GET',
    path: `/progress${one(id)}/learners/export`,
    query: { ...filters, fields: fields?.join(',') },
  });
