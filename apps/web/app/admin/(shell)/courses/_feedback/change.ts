import 'server-only';
import {
  CourseParams,
  SaveSurveyBody,
  SurveyTextsParams,
  type CourseSurvey,
  type SurveyTexts,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fetchSurveyTexts, saveCourseSurvey } from '../../../../_api/course-survey';
import { failureOf } from '../_actions/outcome';
import { coursePath } from '../_course/model';
import { failureText } from '../_copy/reasons';

export type SaveFeedbackResult = { ok: true; survey: CourseSurvey } | { ok: false; reason: string };
export type MoreTextsResult = { ok: true; page: SurveyTexts } | { ok: false };

const CHANGED =
  'Someone changed feedback settings meanwhile. Your edits are still here. Open the latest settings in another tab to review them.';
const FAILED = failureText({ kind: 'failed', requestId: null }, CHANGED);

/** Saves what a course asks. What arrives is read as untrusted input. */
export async function saveFeedback(courseId: unknown, input: unknown): Promise<SaveFeedbackResult> {
  const params = CourseParams.safeParse({ courseId });
  const body = SaveSurveyBody.safeParse(input);
  if (!params.success || !body.success) {
    return { ok: false, reason: FAILED };
  }
  const saved = await saveCourseSurvey(params.data.courseId, body.data);
  if (!saved.ok) {
    return { ok: false, reason: failureText(failureOf(saved), CHANGED) };
  }
  revalidatePath(coursePath(params.data.courseId), 'layout');
  return { ok: true, survey: saved.data };
}

const MoreTexts = SurveyTextsParams.extend({ cursor: z.string().optional() });

/** The next page of what people wrote for one question. */
export async function readMoreTexts(input: unknown): Promise<MoreTextsResult> {
  const asked = MoreTexts.safeParse(input);
  if (!asked.success) {
    return { ok: false };
  }
  const found = await fetchSurveyTexts(asked.data);
  return found.ok ? { ok: true, page: found.data } : { ok: false };
}
