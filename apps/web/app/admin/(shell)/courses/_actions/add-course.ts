import 'server-only';
import { LtiToolParams, type CoverPhoto } from '@open-lms/contracts';
import { z } from 'zod';
import { createCourse, createToolCourse } from '../../../../_api/courses';
import type { Course } from '../../../../_api/course-shape';
import { defaultPhotoOf } from '../_cover/picture';
import { checkForm, type FormValues } from '../_form/course-form';
import { metCourse } from '../_form/met-course';
import { seenFormOf } from '../_form/seen-form';
import type { SaveResult } from './change';
import { BROKEN, done, refusedFor, Values } from './form-input';
import { failureOf } from './outcome';

const TryKey = z.guid().optional();

/**
 * The photo a new course starts with, also when nobody chose one: stored, so that a new name does
 * not change its picture later.
 */
const photoFor = ({ coverPhoto, title }: z.infer<typeof Values>): CoverPhoto | undefined =>
  coverPhoto || defaultPhotoOf(title)?.name;

/** With a key it may be the course of an earlier try, which somebody has changed since. */
function madeAs(course: Course, values: FormValues, hasKey: boolean): SaveResult {
  const saved = done(course.id);
  const now = seenFormOf(course);
  return hasKey && metCourse(values, now) ? { kind: 'changed_meanwhile', now } : saved;
}

/** Creates a course from the form, as a draft. It may have nothing to open yet. */
export async function addCourse(input: unknown, sentKey?: unknown): Promise<SaveResult> {
  const values = Values.safeParse(input);
  const key = TryKey.safeParse(sentKey);
  if (!values.success || !key.success) {
    return BROKEN;
  }
  const checked = checkForm(values.data, { contentOptional: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const body = { ...checked.body, coverPhoto: photoFor(values.data) };
  const answer = await createCourse(key.data ? { ...body, key: key.data } : body);
  if (answer.ok) {
    return madeAs(answer.data, values.data, key.data !== undefined);
  }
  // The only conflict of a course sent with a key: the one it made has been deleted.
  if (key.data && answer.kind === 'conflict') {
    return { kind: 'gone' };
  }
  return answer.kind === 'invalid' ? refusedFor(answer.paths) : failureOf(answer);
}

/** Creates a course that opens an outside tool, as a draft. A tool that is gone is a `conflict`. */
export async function addToolCourse(input: unknown, tool: unknown): Promise<SaveResult> {
  const values = Values.safeParse(input);
  const params = LtiToolParams.safeParse({ toolId: tool });
  if (!values.success || !params.success) {
    return BROKEN;
  }
  const checked = checkForm(values.data, { contentFixed: true });
  if (!checked.ok) {
    return { kind: 'invalid', errors: checked.errors };
  }
  const content = { kind: 'lti', toolId: params.data.toolId } as const;
  const answer = await createToolCourse({
    ...checked.body,
    content,
    coverPhoto: photoFor(values.data),
  });
  if (answer.ok) {
    return done(answer.data.id);
  }
  if (answer.kind === 'tools_off') {
    return { kind: answer.kind, title: null };
  }
  if (answer.kind !== 'invalid') {
    return failureOf(answer);
  }
  return answer.paths.some((path) => path.includes('content'))
    ? { kind: 'conflict' }
    : refusedFor(answer.paths);
}
