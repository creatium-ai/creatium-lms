import { z } from 'zod';

/** The course a person picks as the active one: the home and the list open on it. */
export const ActiveCourseBody = z.strictObject({ courseId: z.guid() });
export type ActiveCourseBody = z.infer<typeof ActiveCourseBody>;

export const ActiveCourse = z.object({ courseId: z.guid() });
export type ActiveCourse = z.infer<typeof ActiveCourse>;
