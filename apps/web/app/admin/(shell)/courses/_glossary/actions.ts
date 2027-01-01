'use server';

import {
  CourseParams,
  GlossarySettings,
  NewTermBody,
  SaveTermBody,
  TermParams,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import {
  addTerm,
  declineTerm,
  removeTerm,
  saveGlossarySettings,
  saveTerm,
} from '../../../../_api/course-glossary';
import { coursePath } from '../_course/model';

/** `saved`, or why not: `wrongText` has words for it. */
export type TermResult = string;

const SAVED = 'saved';
const INVALID = 'invalid';
const CHANGED = 'changed';

const REFUSED: Readonly<Record<string, string>> = {
  'body.term': 'known',
  'body.id': 'differs',
  body: 'full',
};

interface Answer {
  ok: boolean;
  kind?: string;
  paths?: string[];
}

/** After anything that could have changed the list, the page reads it again. */
function done(courseId: string, { ok, kind = '', paths = [] }: Answer): TermResult {
  const result = kind === 'conflict' ? (REFUSED[paths[0] ?? ''] ?? CHANGED) : kind;
  if (ok || [CHANGED, 'differs', 'not_found'].includes(result)) {
    revalidatePath(coursePath(courseId), 'layout');
  }
  if (ok) {
    return SAVED;
  }
  return result === 'not_found' ? 'gone' : result;
}

export async function letSuggestAction(id: string, suggestions: unknown): Promise<TermResult> {
  const course = CourseParams.safeParse({ courseId: id });
  const body = GlossarySettings.safeParse({ suggestions });
  if (!course.success || !body.success) {
    return INVALID;
  }
  const { courseId } = course.data;
  return done(courseId, await saveGlossarySettings(courseId, body.data));
}

export async function addTermAction(id: string, input: unknown): Promise<TermResult> {
  const course = CourseParams.safeParse({ courseId: id });
  const body = NewTermBody.safeParse(input);
  if (!course.success || !body.success) {
    return INVALID;
  }
  const { courseId } = course.data;
  return done(courseId, await addTerm(courseId, body.data));
}

/** Saves a term as it is given, which also accepts one that was suggested. */
export async function saveTermAction(place: TermParams, input: unknown): Promise<TermResult> {
  const params = TermParams.safeParse(place);
  const body = SaveTermBody.safeParse(input);
  if (!params.success || !body.success) {
    return INVALID;
  }
  return done(params.data.courseId, await saveTerm(params.data, body.data));
}

export async function declineTermAction(place: TermParams): Promise<TermResult> {
  const params = TermParams.safeParse(place);
  return params.success ? done(params.data.courseId, await declineTerm(params.data)) : INVALID;
}

/** One that is gone already is what was asked for. */
export async function removeTermAction(place: TermParams): Promise<TermResult> {
  const params = TermParams.safeParse(place);
  if (!params.success) {
    return INVALID;
  }
  const result = done(params.data.courseId, await removeTerm(params.data));
  return result === 'gone' ? SAVED : result;
}
