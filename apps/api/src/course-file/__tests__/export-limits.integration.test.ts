import { type CourseContents, readCourseContents } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COURSE_FILE_LIMITS } from '../limits.js';
import { checkSize } from '../size.js';
import { type CourseWorld, filesIn, openCourseWorld } from './course-world.js';

// What a course may hold to be downloaded, asked of the course that holds everything.

let w: CourseWorld;
let whole: CourseContents;
/** How many files its download has, as an import counts them. */
let inFile: number;

beforeAll(async () => {
  w = await openCourseWorld();
  const author = await w.actor(['author']);
  const actor = { organisationId: w.org, id: author.id, requestId: null };
  const id = await w.wholeCourse(author);
  const limits = { take: () => undefined, check: () => undefined };
  whole = (await readCourseContents(w.db, actor, id, limits)) as CourseContents;
  inFile = (await filesIn(await w.download(author, id))).size;
});
afterAll(() => w.close());

/** The course with more files in its SCORM package. */
function withFiles(paths: readonly string[]): CourseContents {
  const added = paths.map((path) => ({ path, size: 1 }));
  return {
    ...whole,
    uploads: whole.uploads.map((upload) =>
      upload.kind === 'scorm' ? { ...upload, files: [...upload.files, ...added] } : upload,
    ),
  };
}
const numbered = (count: number) => Array.from({ length: count }, (_, at) => `${at}.txt`);

describe('the number of files of a course', () => {
  it('may be as many as an import takes, and one more is refused', () => {
    const room = COURSE_FILE_LIMITS.maxFiles - inFile;
    expect(() => checkSize(withFiles(numbered(room)))).not.toThrow();
    expect(() => checkSize(withFiles(numbered(room + 1)))).toThrow(/20,000 files/);
  });
});
