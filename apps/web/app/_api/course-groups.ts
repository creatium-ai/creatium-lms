import 'server-only';
import {
  CourseGroupMade,
  CourseGroups,
  CoursePeople,
  GroupSetChoices,
  SplitPreview,
  type ChangeCourseGroupBody,
  type ChangeCourseGroupSetBody,
  type NewCourseGroupSetBody,
  type SplitCourseBody,
} from '@open-lms/contracts';
import { cache } from 'react';
import { z } from 'zod';
import { callAdminApi, type ApiRequest, type ApiResult } from './admin-call';

const at = (courseId: string, rest: string): string =>
  `/courses/${encodeURIComponent(courseId)}/${rest}`;
const groupAt = (courseId: string, id: string): string =>
  at(courseId, `groups/${encodeURIComponent(id)}`);
const setAt = (courseId: string, id: string): string =>
  at(courseId, `group-sets/${encodeURIComponent(id)}`);

/** The groups and sets of a course, asked for once by a page. */
export const loadCourseGroups = cache((courseId: string): Promise<ApiResult<CourseGroups>> =>
  callAdminApi({ path: at(courseId, 'groups'), shape: CourseGroups }),
);

/** The sets an author can choose for a lesson. Writing lessons is enough to be told. */
export const loadGroupSets = (courseId: string): Promise<ApiResult<GroupSetChoices>> =>
  callAdminApi({ path: at(courseId, 'group-sets'), shape: GroupSetChoices });

/** `query` is the API's own query string. */
export const fetchCoursePeople = (
  courseId: string,
  query: string,
): Promise<ApiResult<CoursePeople>> =>
  callAdminApi({ path: at(courseId, `group-people?${query}`), shape: CoursePeople });

export const fetchSplit = (courseId: string, into: number): Promise<ApiResult<SplitPreview>> =>
  callAdminApi({ path: at(courseId, `group-split?into=${into}`), shape: SplitPreview });

export const saveSplit = (
  courseId: string,
  body: SplitCourseBody,
): Promise<ApiResult<CourseGroups>> =>
  callAdminApi({ method: 'POST', path: at(courseId, 'group-split'), body, shape: CourseGroups });

const made = (
  method: ApiRequest<unknown>['method'],
  path: string,
  body: unknown,
): Promise<ApiResult<CourseGroupMade>> =>
  callAdminApi({ method, path, body, shape: CourseGroupMade });

export const addCourseGroup = (courseId: string, body: { name: string; personIds: string[] }) =>
  made('POST', at(courseId, 'groups'), body);

export const changeCourseGroup = (courseId: string, id: string, body: ChangeCourseGroupBody) =>
  made('PATCH', groupAt(courseId, id), body);

/** Deletes it with as many people in it as were seen, and not with others. */
export const deleteCourseGroup = (
  courseId: string,
  id: string,
  people: number,
): Promise<ApiResult<null>> =>
  callAdminApi({
    method: 'DELETE',
    path: `${groupAt(courseId, id)}?people=${people}`,
    shape: z.null(),
  });

export const addGroupSet = (courseId: string, body: NewCourseGroupSetBody) =>
  made('POST', at(courseId, 'group-sets'), body);

export const changeGroupSet = (courseId: string, id: string, body: ChangeCourseGroupSetBody) =>
  made('PATCH', setAt(courseId, id), body);

export const deleteGroupSet = (courseId: string, id: string): Promise<ApiResult<null>> =>
  callAdminApi({ method: 'DELETE', path: setAt(courseId, id), shape: z.null() });
