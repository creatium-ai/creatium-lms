import { z } from 'zod';
import { COURSE_JSON, CourseFile, Header, lessonsOf } from './format.js';
import { type Files } from './files.js';
import { NEWEST_VERSION, ORDER_VERSION } from './lesson-version.js';
import { MAX_COURSE_JSON, MAX_IDENTIFIER } from './limits.js';
import { refusedFile } from './refused.js';

const NOT_ONE = 'This is not the file of a course that was downloaded from this LMS';
const NEWER = 'This file is from a newer version of the LMS. Update this one, then try again.';

/** Where in a file something is wrong, for whoever wants to find it there. */
export function refusedShape(
  name: string,
  { issues: [first] }: z.ZodError,
  what = 'Something in the file of this course',
) {
  const path = [name, ...first.path.map(String)].join('.');
  return refusedFile(`${what} is not as it should be: ${first.message}`, path);
}

const Named = z.looseObject({ title: z.string() });

/** The lesson with something wrong in it, by its name. Nothing of what is read here is checked. */
function lessonNamed(value: unknown, path: readonly PropertyKey[]): string | undefined {
  const toLesson = path[0] === 'modules' && path[2] === 'lessons' ? path.slice(0, 4) : [];
  const found = toLesson.reduce<unknown>((at, key) => (at as never)?.[key], value);
  const lesson = Named.safeParse(toLesson.length === 4 ? found : undefined);
  return lesson.success ? `The lesson "${lesson.data.title}"` : undefined;
}

/** Reads what the course is. Nothing is taken that the LMS would refuse from its own pages. */
export async function readCourse(files: Files): Promise<CourseFile> {
  if (!files.has(COURSE_JSON)) {
    throw refusedFile(NOT_ONE);
  }
  const value = await files.json(COURSE_JSON, MAX_COURSE_JSON);
  const header = Header.safeParse(value);
  if (!header.success) {
    throw refusedFile(NOT_ONE, COURSE_JSON);
  }
  if (header.data.version > NEWEST_VERSION) {
    throw refusedFile(NEWER, `${COURSE_JSON}.version`);
  }
  const course = CourseFile.safeParse(value);
  if (!course.success) {
    const [{ path }] = course.error.issues;
    throw refusedShape(COURSE_JSON, course.error, lessonNamed(value, path));
  }
  checkIdentifiers(course.data);
  return course.data;
}

function checkIdentifiers(course: CourseFile): void {
  for (const { content } of lessonsOf(course)) {
    if (content.kind !== 'scorm') {
      continue;
    }
    const valid = content.prerequisites
      ? course.version >= ORDER_VERSION && content.identifier
      : (content.identifier?.length ?? 0) <= MAX_IDENTIFIER;
    if (!valid) {
      throw refusedFile('The lesson identifier does not match this file version', COURSE_JSON);
    }
  }
}
