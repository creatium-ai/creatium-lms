import 'server-only';
import { CourseContentInput, CourseParams, type CourseWas } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { changeCourseTool, fetchCourse } from '../../../../_api/courses';
import { coursePath } from '../_course/model';
import { isTooLongAddress } from '../_form/course-form';
import { expiredChoice, failureOf, isPublishedMeanwhile, type Failure } from './outcome';

type CheckFailure = Failure | { kind: 'not_checked'; requestId: string | null };

export type ChangeToolResult =
  | { kind: 'saved' }
  /** The tool is no longer there, or cannot be opened. */
  | { kind: 'wrong_tool' }
  | { kind: 'wrong_link' | 'long_link' }
  | CheckFailure;

const Chosen = z.strictObject({
  wasPublished: z.boolean().optional(),
  was: z.strictObject({ toolId: z.guid(), url: z.string().max(20_000) }).optional(),
  toolId: z.guid(),
  choiceId: z.guid().optional(),
  title: z.string().max(200).optional(),
  url: z.string().max(20_000),
});

const comparisonOf = (was: z.infer<typeof Chosen>['was']): CourseWas | undefined =>
  was && { content: { kind: 'lti', ...was } };

const refusedBy = (answer: ApiFailure): ChangeToolResult => {
  if (isPublishedMeanwhile(answer)) {
    return { kind: 'published_meanwhile' };
  }
  if (expiredChoice(answer)) {
    return { kind: 'choice_expired' };
  }
  if (answer.kind !== 'invalid') {
    return failureOf(answer);
  }
  return answer.paths.some((path) => path.endsWith('url'))
    ? { kind: 'wrong_link' }
    : { kind: 'wrong_tool' };
};

/**
 * Why the tool must not be sent. A page that was opened before the course got other content still
 * offers this, and saving would replace what the course opens now.
 */
async function otherContent(id: string): Promise<CheckFailure | null> {
  const now = await fetchCourse(id);
  if (!now.ok) {
    const failure = failureOf(now);
    if (failure.kind === 'unreachable' || failure.kind === 'failed') {
      return { kind: 'not_checked', requestId: failure.requestId ?? null };
    }
    return failure;
  }
  return now.data.content?.kind === 'lti' ? null : { kind: 'conflict' };
}

/** Lets a course open another outside tool, or another link in it. An empty link is the tool's own. */
export async function changeTool(id: unknown, input: unknown): Promise<ChangeToolResult> {
  const params = CourseParams.safeParse({ courseId: id });
  const chosen = Chosen.safeParse(input);
  if (!params.success || !chosen.success) {
    return { kind: 'failed', requestId: null };
  }
  const { toolId, url } = chosen.data;
  const content = CourseContentInput.safeParse({
    kind: 'lti',
    toolId,
    choiceId: chosen.data.choiceId,
    url: url.trim() || undefined,
  });
  if (!content.success) {
    return { kind: content.error.issues.some(isTooLongAddress) ? 'long_link' : 'wrong_link' };
  }
  const { courseId } = params.data;
  const refused = await otherContent(courseId);
  if (refused) {
    return refused;
  }
  const answer = await changeCourseTool(courseId, {
    content: content.data,
    was: comparisonOf(chosen.data.was),
    wasPublished: chosen.data.wasPublished,
  });
  if (!answer.ok && answer.kind === 'tools_off') {
    return { kind: answer.kind, title: null };
  }
  if (!answer.ok) {
    return refusedBy(answer);
  }
  revalidatePath(coursePath(courseId));
  return { kind: 'saved' };
}
