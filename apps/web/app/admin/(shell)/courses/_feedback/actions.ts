'use server';

import type { CourseSurvey, SaveSurveyBody } from '@open-lms/contracts';
import {
  readFeedback,
  readMoreTexts,
  saveFeedback,
  type MoreTextsResult,
  type SaveFeedbackResult,
} from './change';

// Server actions, so Next.js checks that a call comes from this site before it runs. The arguments
// are typed for the screen only: they are read again as untrusted input.
export async function saveFeedbackAction(
  courseId: string,
  body: SaveSurveyBody,
): Promise<SaveFeedbackResult> {
  return saveFeedback(courseId, body);
}

export async function readFeedbackAction(courseId: string): Promise<CourseSurvey | null> {
  return readFeedback(courseId);
}

export async function moreTextsAction(input: {
  courseId: string;
  questionId: string;
  cursor?: string;
}): Promise<MoreTextsResult> {
  return readMoreTexts(input);
}
