import { z } from 'zod';

export const COURSE_KINDS = [
  'link',
  'video',
  'coach',
  'roleplay',
  'scorm',
  'cmi5',
  'lti',
  'page',
  'file',
  'session',
  'questions',
  'collection',
  'assignment',
  'poll',
] as const;
export const CourseKind = z.enum(COURSE_KINDS);
export type CourseKind = z.infer<typeof CourseKind>;
