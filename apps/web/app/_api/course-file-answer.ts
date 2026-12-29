import { ImportedCourse as Answer } from '@open-lms/contracts';
import type { z } from 'zod';
import { Course } from './course-shape';

/** With the course as the pages know it, so one of a newer type stays readable. */
export const ImportedCourse = Answer.extend({ course: Course });
export type ImportedCourse = z.infer<typeof ImportedCourse>;
