import { readFile } from 'node:fs/promises';
import { fitsInCourse, linkedCourseFields } from '@open-lms/contracts';
import { type ReadyCourse } from '@open-lms/db';
import { z } from 'zod';
import { type Log } from '../http/request-context.js';

const FILE_VAR = 'LMS_SAMPLE_COURSE_FILE';
const MAX_COURSES = 20;
const MAX_COMPANIES = 100;

/** Not its address: that belongs to whoever signs up with it first. */
const CompanyId = z.guid('Give the id of a company, not its address').toLowerCase();

const { title, description, category, objectives, modules } = linkedCourseFields;

const SampleCourse = fitsInCourse(
  z.strictObject({
    title,
    description,
    category,
    /** An empty list is refused: it would be easy to take for "every company". */
    onlyFor: z.array(CompanyId).min(1).max(MAX_COMPANIES).optional(),
    objectives,
    modules,
  }),
);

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
