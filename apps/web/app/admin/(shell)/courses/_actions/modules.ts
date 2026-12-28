import 'server-only';
import { CourseParams, SaveModulesBody, type SavedItem } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { fetchModules, saveModules, type ModulesResult } from '../../../../_api/course-modules';
import type { CourseModules } from '../../../../_api/course-shape';
import { coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';
import { failureOf, type Failure } from './outcome';

export type ModulesAnswer =
  | { kind: 'modules'; modules: CourseModules }
  /** Someone else changed them since they were read. Nothing was saved. */
  | { kind: 'modules_changed' }
  | Failure;

const BROKEN = { kind: 'failed', requestId: null } as const;

const PLACE = /\bmodules\.(\d+)\.items\.(\d+)\./;

/** The item at this place of a save. */
function itemAt(path: string, sent: SaveModulesBody | undefined): SavedItem | undefined {
  const [, module, item] = PLACE.exec(path) ?? [];
  return sent?.modules[Number(module)]?.items[Number(item)];
}

const titleAt = (path: string, sent: SaveModulesBody | undefined): string | null =>
  itemAt(path, sent)?.title ?? null;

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
  if (result.kind === 'not_in_library' || result.kind === 'tools_off') {
    return { kind: result.kind, title: titleAt(result.path, sent) };
  }
  if (result.kind === 'modules_changed' || result.kind === 'published_meanwhile') {
    return { kind: result.kind };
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
