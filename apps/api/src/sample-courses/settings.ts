import { readFile } from 'node:fs/promises';
import {
  ContentUrl,
  CreateCourseBody,
  ItemDescription,
  LINK_ACTIVITIES,
  LinkOpening,
  canRecord,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  Title,
} from '@open-lms/contracts';
import { type ReadyCourse } from '@open-lms/db';
import { z } from 'zod';
import { type Log } from '../http/request-context.js';

const FILE_VAR = 'LMS_SAMPLE_COURSE_FILE';
const MAX_COURSES = 20;
const MAX_COMPANIES = 100;

const Item = z
  .strictObject({
    type: z.enum(['link', ...LINK_ACTIVITIES]),
    title: Title,
    description: ItemDescription.default(null),
    url: ContentUrl.refine((url) => url.startsWith('https:'), 'Give an https address'),
    openIn: LinkOpening.optional(),
    mayRecord: z.boolean().optional(),
  })
  .refine(
    ({ type, openIn, mayRecord }) =>
      !mayRecord || (type !== 'link' && canRecord({ activity: type, openIn })),
    { path: ['mayRecord'], message: 'Only a coach, roleplay or simulation in a frame can record' },
  );

/** Not its address: that belongs to whoever signs up with it first. */
const CompanyId = z.guid('Give the id of a company, not its address').toLowerCase();

const { description, category, objectives } = CreateCourseBody.shape;

const SampleCourse = z
  .strictObject({
    title: Title,
    description: description.transform((text) => text || null),
    category: category.transform((text) => text || null),
    /** An empty list is refused: it would be easy to take for "every company". */
    onlyFor: z.array(CompanyId).min(1).max(MAX_COMPANIES).optional(),
    objectives: objectives.transform((lines) => lines ?? []),
    modules: z
      .array(z.strictObject({ title: Title, items: z.array(Item).min(1).max(MAX_MODULE_ITEMS) }))
      .min(1)
      .max(MAX_COURSE_MODULES),
  })
  .refine(({ modules }) => modules.flatMap(({ items }) => items).length <= MAX_COURSE_ITEMS, {
    path: ['modules'],
    message: `A course holds at most ${MAX_COURSE_ITEMS} items`,
  });

const SampleFile = z.strictObject({
  courses: z
    .tuple([SampleCourse], SampleCourse)
    .refine((all) => all.length <= MAX_COURSES, `At most ${MAX_COURSES} courses`)
    .refine((all) => new Set(all.map(({ title }) => title)).size === all.length, {
      message: 'Two courses have the same title',
    }),
});

export type SampleCourses = [ReadyCourse, ...ReadyCourse[]];

/** Says where the first mistake is, never what is written there: the links can be private. */
function problemIn({ issues: [issue] }: z.ZodError): string {
  const what = issue.code === 'unrecognized_keys' ? 'has a field that is not known' : issue.message;
  return `${issue.path.join('.') || 'the file'}: ${what}`;
}

/**
 * The ready-made courses, from a file the operator keeps. A file that cannot be
 * used leaves the built-in sample in place, and the log says what to fix.
 */
export async function loadSampleCourses(
  env: Readonly<Record<string, string | undefined>>,
  log: Log,
): Promise<SampleCourses | undefined> {
  const file = env[FILE_VAR]?.trim();
  if (!file) {
    return undefined;
  }
  const refuse = (why: string): undefined => {
    log({ level: 'error', msg: `${FILE_VAR} is not used, the built-in sample is: ${why}` });
    return undefined;
  };
  const text = await readFile(file, 'utf8').catch(() => null);
  if (text === null) {
    return refuse('the file cannot be read');
  }
  let written: unknown;
  try {
    written = JSON.parse(text);
  } catch {
    return refuse('the file is not valid JSON');
  }
  const read = SampleFile.safeParse(written);
  return read.success ? read.data.courses : refuse(problemIn(read.error));
}
