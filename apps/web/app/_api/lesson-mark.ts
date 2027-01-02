import 'server-only';
import {
  type LessonMarkParams,
  LessonStanding,
  type MarkLessonBody,
  type UndoLessonBody,
} from '@open-lms/contracts';
import type { z } from 'zod';
import { callAdminApi, type ApiResult } from './admin-call';

/** One lesson of one person in a course. */
export type LessonOfPerson = z.infer<typeof LessonMarkParams>;

const pathOf = ({ courseId, userId, itemId }: LessonOfPerson): string =>
  `/courses/${courseId}/enrolments/${userId}/lessons/${itemId}/completion`;

/** Marks one lesson as completed by hand. Refused when they completed it themselves. */
export const markLessonCompleted = (
  lesson: LessonOfPerson,
  body: MarkLessonBody,
): Promise<ApiResult<LessonStanding>> =>
  callAdminApi({ method: 'PUT', path: pathOf(lesson), body, shape: LessonStanding });

/** Takes back the mark that was seen. What the person completed themselves is never touched. */
export const takeBackLessonMark = (
  lesson: LessonOfPerson,
  body: UndoLessonBody,
): Promise<ApiResult<LessonStanding>> =>
  callAdminApi({ method: 'DELETE', path: pathOf(lesson), body, shape: LessonStanding });
