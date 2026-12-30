import { z } from 'zod';
import { Description, manyLines, NO_CONTROL, oneLine, Title } from './courses/course.js';

/** What Creatium builds in one lesson. */
export const CREATIUM_SLIDES = { min: 4, max: 31, usual: 10 } as const;
const MAX_TOPIC_LENGTH = 2000;
const MAX_SOURCE_LENGTH = 60_000;

const Line = z.string().trim().min(1).max(200).refine(oneLine, NO_CONTROL);
const Text = (max: number) => z.string().trim().min(1).max(max).refine(manyLines, NO_CONTROL);
const { min, max, usual } = CREATIUM_SLIDES;

/** A course for Creatium to make, as an assistant asks for it. */
export const CreatiumCourseBody = z.strictObject({
  title: Title.describe('The name people will see in the LMS'),
  description: Description.optional().describe('What learners read about the course'),
  topic: Text(MAX_TOPIC_LENGTH).describe(
    'What the course has to teach, in as much detail as known',
  ),
  themeId: Line.describe('The id of a theme from get_creatium_options'),
  presenterId: Line.optional().describe('The id of a presenter from get_creatium_options'),
  slideCount: z.coerce
    .number()
    .int()
    .min(min)
    .max(max)
    .default(usual)
    .describe(`How many slides, ${min} to ${max}. More slides cost more tokens`),
  audience: Line.optional().describe('Who it is for, such as new warehouse staff'),
  objective: Text(500).optional().describe('What people should be able to do afterwards'),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/, 'Use a language code, such as en-US')
    .optional()
    .describe(
      'The language of the course as a code, such as en-US or es-ES. English when left out',
    ),
  sourceText: Text(MAX_SOURCE_LENGTH)
    .optional()
    .describe('Material the course must be based on, such as a policy. It is sent to Creatium'),
});
export type CreatiumCourseBody = z.infer<typeof CreatiumCourseBody>;

/** A new course made from one that Creatium made before. */
export const CreatiumRemixBody = z.strictObject({
  courseId: z.guid().describe('The course to start from, from list_creatium_courses'),
  title: Title.describe('The name of the new course'),
  description: Description.optional().describe('What learners read about the new course'),
  changes: Text(MAX_TOPIC_LENGTH).describe('What has to be different, in plain words'),
});
export type CreatiumRemixBody = z.infer<typeof CreatiumRemixBody>;

export const CreatiumCoursesQuery = z.strictObject({
  whose: z
    .enum(['mine', 'everyone'])
    .default('mine')
    .describe('everyone: every finished course that Creatium made here, to start a new one from'),
});

/** What to ask the cost of. */
export const CreatiumCostQuery = z.strictObject({
  slideCount: z.coerce
    .number()
    .int()
    .min(min)
    .max(max)
    .default(usual)
    .describe(`How many slides, ${min} to ${max}`),
});

/** In Creatium tokens. Null: Creatium could not say. */
export const CreatiumCost = z.object({
  estimate: z.number().nullable(),
  balance: z.number().nullable(),
  /** What it means, for the person who asked. */
  message: z.string(),
});
export type CreatiumCost = z.infer<typeof CreatiumCost>;

export const CREATIUM_COURSE_STATUSES = ['making', 'ready', 'failed'] as const;

export const CREATIUM_COURSE_PROBLEMS = [
  /** Whoever asked, or their assistant, may no longer do so. */
  'not_allowed',
  'key_missing',
  'key_refused',
  'no_access',
  'out_of_tokens',
  /** Creatium did not take the request as it was. */
  'not_accepted',
  /** The lesson to start from is not in the Creatium account. */
  'lesson_gone',
  /** Creatium began and could not finish. */
  'not_made',
  /** Creatium copied the lesson and could not make the change that was asked for. */
  'remix_not_applied',
  /** Creatium no longer knows the job. */
  'lost',
  'package_refused',
  'no_room',
  'timed_out',
] as const;
export type CreatiumCourseProblem = (typeof CREATIUM_COURSE_PROBLEMS)[number];

/** A course asked for from Creatium. `courseId` is there once it is a draft in the LMS. */
export const CreatiumCourse = z.object({
  id: z.guid(),
  title: z.string(),
  status: z.enum(CREATIUM_COURSE_STATUSES),
  courseId: z.guid().nullable(),
  /** How it stands and what to do next, for the person who asked. */
  message: z.string(),
  createdAt: z.iso.datetime(),
});
export type CreatiumCourse = z.infer<typeof CreatiumCourse>;

export const CreatiumCourseList = z.object({ items: z.array(CreatiumCourse) });
export type CreatiumCourseList = z.infer<typeof CreatiumCourseList>;

const Choice = z.object({ id: z.string(), name: z.string() });
/** The looks and voices the organisation has at Creatium. */
export const CreatiumOptions = z.object({
  themes: z.array(Choice),
  presenters: z.array(Choice),
});
export type CreatiumOptions = z.infer<typeof CreatiumOptions>;
