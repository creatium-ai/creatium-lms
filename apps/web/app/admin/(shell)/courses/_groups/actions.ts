'use server';

import type {
  ChangeCourseGroupBody,
  ChangeCourseGroupSetBody,
  CourseGroup,
  CourseGroups,
  CourseGroupSet,
} from '@open-lms/contracts';
import {
  findPeople,
  previewSplit,
  readGroups,
  removeGroup,
  removeSet,
  saveGroup,
  saveSet,
  sendSplit,
  type Answer,
  type PeoplePage,
  type SplitInto,
} from './change';

// Server actions, so Next.js checks that a call comes from this site before it runs. The arguments
// are typed for the screens only: each is read again as untrusted input.
export async function readCourseGroupsAction(courseId: string): Promise<Answer<CourseGroups>> {
  return readGroups(courseId);
}

export async function findCoursePeopleAction(
  courseId: string,
  asked: { q?: string; groupId?: string; cursor?: string },
): Promise<Answer<PeoplePage>> {
  return findPeople(courseId, asked);
}

/** A new group where there is no id. */
export async function saveCourseGroupAction(
  courseId: string,
  id: string | null,
  change: ChangeCourseGroupBody,
): Promise<Answer<null>> {
  return saveGroup(courseId, id, change);
}

export async function deleteCourseGroupAction(
  courseId: string,
  group: Pick<CourseGroup, 'id' | 'people'>,
): Promise<Answer<null>> {
  return removeGroup(courseId, group);
}

export async function previewSplitAction(
  courseId: string,
  into: number,
): Promise<Answer<SplitInto[]>> {
  return previewSplit(courseId, into);
}

export async function saveSplitAction(
  courseId: string,
  groups: { name: string; personIds: string[] }[],
): Promise<Answer<null>> {
  return sendSplit(courseId, groups);
}

/** A new set where there is no id. */
export async function saveGroupSetAction(
  courseId: string,
  id: string | null,
  change: ChangeCourseGroupSetBody,
): Promise<Answer<null>> {
  return saveSet(courseId, id, change);
}

export async function deleteGroupSetAction(
  courseId: string,
  set: Pick<CourseGroupSet, 'id'>,
): Promise<Answer<null>> {
  return removeSet(courseId, set.id);
}
