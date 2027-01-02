import 'server-only';
import {
  CourseParams,
  cutText,
  MAX_SEARCH_LENGTH,
  SaveModulesBody,
  type SavedItem,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { fetchModules, saveModules, type ModulesResult } from '../../../../_api/course-modules';
import type { CourseModules } from '../../../../_api/course-shape';
import { fetchCourses } from '../../../../_api/courses';
import { coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';
import { expiredChoice, failureOf, goneFile, nothingShown, type Failure } from './outcome';

export type ModulesAnswer =
  | { kind: 'modules'; modules: CourseModules }
  /** Someone else changed them since they were read. Nothing was saved. */
  | { kind: 'modules_changed' }
  | Failure;

export type FoundResult = { kind: 'found'; id: string | null } | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

const PLACE = /\bmodules\.(\d+)\.items\.(\d+)\./;

/** The item at this place of a save. */
function itemAt(path: string, sent: SaveModulesBody | undefined): SavedItem | undefined {
  const [, module, item] = PLACE.exec(path) ?? [];
  return sent?.modules[Number(module)]?.items[Number(item)];
}

const titleAt = (path: string, sent: SaveModulesBody | undefined): string | null =>
  itemAt(path, sent)?.title ?? null;

/** What the path of a refused save says, the first of them that is there. */
const SAID_BY: readonly (readonly [string, Failure])[] = [
  ['opens', { kind: 'waits_in_circle' }],
  ['opensFor', { kind: 'people_gone' }],
  // What people did already that a save would undo.
  ['poll', { kind: 'poll_answered' }],
  ['peerReview', { kind: 'reviews_begun' }],
  ['modules', { kind: 'required_lesson' }],
  ['group_set', { kind: 'no_such_group_set' }],
  ['skillIds', { kind: 'no_such_skill' }],
];

function conflictOf(failure: ApiFailure): Failure | undefined {
  if (failure.kind !== 'conflict') {
    return undefined;
  }
  if (nothingShown(failure)) {
    return { kind: 'nothing_shown' };
  }
  return SAID_BY.find(([path]) => failure.paths?.includes(path))?.[1];
}

/** The lesson whose tool the API refused. One from the library has its tool from there. */
function refusedTool(
  { paths }: { paths: readonly string[] },
  sent: SaveModulesBody | undefined,
): Failure | null {
  const item = paths.map((path) => itemAt(path, sent)).find((found) => found !== undefined);
  const hasTool = item?.content?.kind === 'lti' || item?.libraryItemId !== undefined;
  return hasTool ? { kind: 'tool_refused', title: item?.title ?? null } : null;
}

function answerOf(result: ModulesResult, sent?: SaveModulesBody): ModulesAnswer {
  if (result.ok) {
    return { kind: 'modules', modules: result.data };
  }
  if (result.kind === 'modules_changed' || result.kind === 'published_meanwhile') {
    return { kind: result.kind };
  }
  if ('path' in result) {
    return { kind: result.kind, title: titleAt(result.path, sent) };
  }
  const file = goneFile(result);
  if (file !== undefined) {
    return { kind: 'file_gone', title: titleAt(file, sent) };
  }
  const conflict = conflictOf(result);
  if (conflict) {
    return conflict;
  }
  if (expiredChoice(result)) {
    return { kind: 'choice_expired' };
  }
  const refused = result.kind === 'invalid' ? refusedTool(result, sent) : null;
  return refused ?? failureOf(result);
}

export async function readCourseModules(id: unknown): Promise<ModulesAnswer> {
  const params = CourseParams.safeParse({ courseId: id });
  return params.success ? answerOf(await fetchModules(params.data.courseId)) : BROKEN;
}

/** Saves what a course is made of, all of it at once. */
export async function saveCourseModules(id: unknown, input: unknown): Promise<ModulesAnswer> {
  const params = CourseParams.safeParse({ courseId: id });
  const body = SaveModulesBody.safeParse(input);
  if (!params.success) {
    return BROKEN;
  }
  if (!body.success) {
    // Two people's changes together can be more than a course may hold.
    return { kind: 'conflict' };
  }
  const { courseId } = params.data;
  const answer = answerOf(await saveModules(courseId, body.data), body.data);
  if (answer.kind === 'modules') {
    revalidatePath(COURSES_PATH);
    revalidatePath(coursePath(courseId));
  }
  return answer;
}

const MINUTE_MS = 60 * 1000;
const Age = z.number().min(0);
/** As many as the API gives in one page. */
const PAGE = 100;

/**
 * The course that a save made when its answer never came: this person's own draft of that name with
 * nothing in it, never touched, and not older than that save, which was sent `age` milliseconds
 * ago. Null when there is none.
 */
export async function findUnanswered(title: unknown, age: unknown): Promise<FoundResult> {
  const sentAgo = Age.safeParse(age);
  if (typeof title !== 'string' || title.trim() === '' || !sentAgo.success) {
    return BROKEN;
  }
  const name = title.trim();
  const query = new URLSearchParams({
    search: cutText(name, MAX_SEARCH_LENGTH).trim(),
    published: 'false',
    mine: 'true',
    limit: String(PAGE),
  });
  const answer = await fetchCourses(String(query));
  if (!answer.ok) {
    return failureOf(answer);
  }
  const since = Date.now() - sentAgo.data - MINUTE_MS;
  const found = answer.data.items.find(
    (course) =>
      course.title === name &&
      !course.published &&
      course.content === null &&
      course.moduleCounts === undefined &&
      course.createdAt === course.updatedAt &&
      Date.parse(course.createdAt) > since,
  );
  return { kind: 'found', id: found?.id ?? null };
}
