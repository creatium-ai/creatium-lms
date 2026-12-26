import { type z } from 'zod';
import { COURSE_JSON, CourseFile, Header } from './format.js';
import { type Files } from './files.js';
import { MAX_COURSE_JSON } from './limits.js';
import { refusedFile } from './refused.js';

const NOT_ONE = 'This is not the file of a course that was downloaded from this LMS';
const NEWER = 'This file is from a newer version of the LMS. Update this one, then try again.';

/** Where in a file something is wrong, for whoever wants to find it there. */
export function refusedShape(name: string, { issues: [first] }: z.ZodError) {
  const path = [name, ...first.path.map(String)].join('.');
  return refusedFile(
    `Something in the file of this course is not as it should be: ${first.message}`,
    path,
  );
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
  if (header.data.version > CourseFile.shape.version.value) {
    throw refusedFile(NEWER, `${COURSE_JSON}.version`);
  }
  const course = CourseFile.safeParse(value);
  if (!course.success) {
    throw refusedShape(COURSE_JSON, course.error);
  }
  return course.data;
}
