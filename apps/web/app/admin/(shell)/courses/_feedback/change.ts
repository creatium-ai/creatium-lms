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
import {
  fetchCourseSurvey,
  fetchSurveyTexts,
  saveCourseSurvey,
} from '../../../../_api/course-survey';
import { failureOf } from '../_actions/outcome';
import { coursePath } from '../_course/model';
import { failureText } from '../_copy/reasons';
import { REVIEW_COPY } from './copy';

export type SaveFeedbackResult =
  { ok: true; survey: CourseSurvey } | { ok: false; reason: string; review?: CourseSurvey | null };
export type MoreTextsResult = { ok: true; page: SurveyTexts } | { ok: false };

const FAILED = failureText({ kind: 'failed', requestId: null }, REVIEW_COPY.changed);

/** Saves what a course asks. What arrives is read as untrusted input. */
export async function saveFeedback(courseId: unknown, input: unknown): Promise<SaveFeedbackResult> {
  const params = CourseParams.safeParse({ courseId });
  const body = SaveSurveyBody.safeParse(input);
  if (!params.success || !body.success) {
    return { ok: false, reason: FAILED };
  }
  const saved = await saveCourseSurvey(params.data.courseId, body.data);
  if (!saved.ok) {
    const review = saved.kind === 'conflict' ? await readFeedback(params.data.courseId) : undefined;
    return {
      ok: false,
      reason: failureText(
        failureOf(saved),
        review === null ? REVIEW_COPY.unread : REVIEW_COPY.changed,
      ),
      ...(review === undefined ? {} : { review }),
    };
  }
  revalidatePath(coursePath(params.data.courseId), 'layout');
  return { ok: true, survey: saved.data };
}

/** Reads the current settings with the same authorization as the feedback page. */
export async function readFeedback(courseId: unknown): Promise<CourseSurvey | null> {
  const params = CourseParams.safeParse({ courseId });
  if (!params.success) {
    return null;
  }
  const answer = await fetchCourseSurvey(params.data.courseId).catch(() => null);
  return answer?.ok ? answer.data : null;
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
