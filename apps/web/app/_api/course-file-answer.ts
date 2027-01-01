import { ImportedCourse as Answer, ImportedMoodleCourse as FromMoodle } from '@open-lms/contracts';
import type { z } from 'zod';
import { Course } from './course-shape';

/** With the course as the pages know it, so one of a newer type stays readable. */
export const ImportedCourse = Answer.extend({ course: Course });
export type ImportedCourse = z.infer<typeof ImportedCourse>;

export const ImportedMoodleCourse = FromMoodle.extend({ course: Course });
export type ImportedMoodleCourse = z.infer<typeof ImportedMoodleCourse>;
