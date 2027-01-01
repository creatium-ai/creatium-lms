'use server';

import {
  assignCourse,
  countAssignment,
  findAudiences,
  unassignCourse,
  type AssignResult,
  type AudiencesFound,
  type CountResult,
  type UnassignResult,
} from './assign';
import { addCourse, addToolCourse } from './add-course';
import { changeCourse, sendPicture, type SaveResult } from './change';
import { readCatalogSetting } from '../_catalog/actions';
import type { CatalogRead } from '../_catalog/use-catalog';
import { makeAgain, makeCopy, type CopyResult } from './copy';
import { removeCourse, type DeleteResult } from './delete';
import { setBulkDue, setDates, type DatesResult, type DueAnswer } from './dates';
import { setOwnDue, setRuleDue, type DueResult } from './due';
import { markLearner, unmarkLearner, type MarkResult } from './mark';
import {
  enrolRound,
  removeLearner,
  searchPeople,
  type RemoveResult,
  type SearchResult,
} from './enrol';
import { findCourses, type CoursePick } from './find-courses';
import { madePicture, type MakingAnswer } from './made-picture';
import {
  findUnanswered,
  readCourseModules,
  saveCourseModules,
  type FoundResult,
  type ModulesAnswer,
} from './modules';
import { publishCourse, type PublishResult } from './publish';
import { changeTool, type ChangeToolResult } from './tool';
import type { Found } from '../../people/_pick/find';
import type { Enrolled } from '../_enrol/rounds';

// Server actions, so Next.js checks that a call comes from this site before it runs. The
// arguments are typed for the screens only: each is read again as untrusted input.
export async function addCourseAction(
  values: unknown,
  key?: unknown,
  earlier?: unknown,
  picturePending?: unknown,
  wasPublished?: unknown,
): Promise<SaveResult> {
  return addCourse(values, key, earlier, picturePending, wasPublished);
}

export async function addToolCourseAction(values: unknown, toolId: unknown): Promise<SaveResult> {
  return addToolCourse(values, toolId);
}

export async function changeCourseAction(id: string, input: unknown): Promise<SaveResult> {
  return changeCourse(id, input);
}

export async function changeToolAction(id: string, tool: unknown): Promise<ChangeToolResult> {
  return changeTool(id, tool);
}

export async function sendPictureAction(
  id: string,
  picture: unknown,
  wasPublished?: boolean,
): Promise<SaveResult> {
  return sendPicture(id, picture, wasPublished);
}

export async function makePictureAction(id: string): Promise<MakingAnswer> {
  return madePicture(id, true);
}

export async function askPictureAction(id: string, orderId?: string): Promise<MakingAnswer> {
  return madePicture(id, false, orderId);
}

export async function publishCourseAction(
  id: string,
  published: boolean,
  seen?: number,
): Promise<PublishResult> {
  return publishCourse(id, published, seen);
}

export async function copyCourseAction(
  id: string,
  shownPhoto?: string,
  key?: string,
): Promise<CopyResult> {
  return makeCopy(id, shownPhoto, key);
}

/** Whether people can enroll themselves in the course. */
export async function readJoiningAction(id: string): Promise<CatalogRead> {
  return readCatalogSetting(id);
}

export async function startAgainAction(
  id: string,
  copy: { shownPhoto?: string; key?: string },
  endJoining: boolean,
): Promise<CopyResult> {
  return makeAgain(id, copy.shownPhoto, copy.key, endJoining);
}

export async function deleteCourseAction(id: string, wasPublished: boolean): Promise<DeleteResult> {
  return removeCourse(id, wasPublished);
}

export async function readModulesAction(id: string): Promise<ModulesAnswer> {
  return readCourseModules(id);
}

export async function saveModulesAction(id: string, body: unknown): Promise<ModulesAnswer> {
  return saveCourseModules(id, body);
}

export async function findUnansweredAction(title: string, age: number): Promise<FoundResult> {
  return findUnanswered(title, age);
}

export async function searchPeopleAction(input: {
  q?: string;
  after?: string;
}): Promise<SearchResult> {
  return searchPeople(input);
}

export async function enrolRoundAction(
  courseId: string,
  userIds: string[],
  due?: unknown,
): Promise<Enrolled[]> {
  return enrolRound(courseId, userIds, due);
}

export async function changeDatesAction(
  courseId: string,
  userId: string,
  change: unknown,
): Promise<DatesResult> {
  return setDates(courseId, userId, change);
}

export async function changeBulkDueAction(input: unknown): Promise<DueAnswer[]> {
  return setBulkDue(input);
}

export async function changeOwnDueAction(
  courseId: string,
  userId: string,
  due: unknown,
  was: unknown,
): Promise<DueResult> {
  return setOwnDue(courseId, userId, due, was);
}

export async function markLearnerAction(
  courseId: string,
  userId: string,
  mark: unknown,
): Promise<MarkResult> {
  return markLearner(courseId, userId, mark);
}

export async function unmarkLearnerAction(
  courseId: string,
  userId: string,
  was: unknown,
): Promise<MarkResult> {
  return unmarkLearner(courseId, userId, was);
}

export async function changeRuleDueAction(
  courseId: string,
  ruleId: string,
  due: unknown,
  was: unknown,
): Promise<DueResult> {
  return setRuleDue(courseId, ruleId, due, was);
}

export async function removeLearnerAction(
  courseId: string,
  userId: string,
  review: string,
): Promise<RemoveResult> {
  return removeLearner(courseId, userId, review);
}

export async function findAudiencesAction(text: unknown, from: unknown): Promise<AudiencesFound> {
  return findAudiences(text, from);
}

export async function findCoursesAction(text: unknown, after: unknown): Promise<Found<CoursePick>> {
  return findCourses(text, after);
}

export async function countAssignmentAction(
  courseId: unknown,
  target: unknown,
): Promise<CountResult> {
  return countAssignment(courseId, target);
}

export async function assignCourseAction(
  courseId: unknown,
  target: unknown,
  due: unknown,
): Promise<AssignResult> {
  return assignCourse(courseId, target, due);
}

export async function unassignCourseAction(
  courseId: unknown,
  ruleId: unknown,
  dueWas: unknown,
): Promise<UnassignResult> {
  return unassignCourse(courseId, ruleId, dueWas);
}
