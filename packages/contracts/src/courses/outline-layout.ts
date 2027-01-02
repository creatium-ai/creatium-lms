import { z } from 'zod';

/**
 * How learners see what a course is made of: a list of modules that open and close, one module at a
 * time, or every lesson in one list. Never by day or week: a course has no days of its own.
 */
export const OUTLINE_LAYOUTS = ['modules', 'one_module', 'lessons'] as const;
export const OutlineLayout = z.enum(OUTLINE_LAYOUTS);
export type OutlineLayout = z.infer<typeof OutlineLayout>;
