import { type CourseContents, readCourseContents } from '@open-lms/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COURSE_FILE_LIMITS, MAX_COURSE_JSON, MAX_LISTED_FILES } from '../limits.js';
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
function withFiles(paths: readonly string[], size = 1): CourseContents {
  const added = paths.map((path) => ({ path, size }));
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

it('counts written pages against the archive byte limit', () => {
  const room = 64 * 1024;
  const nearLimit = withFiles(['media.mp4'], COURSE_FILE_LIMITS.maxUploadBytes - room);
  expect(() => checkSize(nearLimit)).not.toThrow();

  // Both fixture pages can hold another 48 KiB of text. Only their sizes are needed here.
  const written = { ...nearLimit.written, bytes: nearLimit.written.bytes + 2 * 48 * 1024 };
  expect(() => checkSize({ ...nearLimit, written })).toThrow(/512 MiB/);
});

/** The course with its SCORM package played by this many lessons, with these files in it. */
function playedOften(lessons: number, paths: readonly string[]): CourseContents {
  const added = withFiles(paths);
  const scorm = added.uploads.find(({ kind }) => kind === 'scorm')?.storagePrefix ?? '';
  const one = added.played.find(({ storagePrefix }) => storagePrefix === scorm)!;
  const more = Array.from({ length: lessons }, () => one);
  return { ...added, played: [...added.played, ...more] };
}
const LESSONS = 200;
const long = (name: string, letter: string, letters: number) => `${letter.repeat(letters)}${name}`;

describe('what is said of a course that is too large', () => {
  it.each([
    [
      'lists of files that are too long',
      () => playedOften(LESSONS, numbered(MAX_LISTED_FILES / LESSONS)),
      /list more than 200,000 files, each counted once for every lesson/,
    ],
    [
      'names that take too many bytes',
      () =>
        playedOften(
          LESSONS,
          numbered(200).map((name) => long(name, 'n', 600)),
        ),
      /names of the files of its packages take more than 20 MiB/,
    ],
    [
      'texts that are too long',
      () => ({
        ...whole,
        course: { ...whole.course, description: 'd'.repeat(MAX_COURSE_JSON) },
      }),
      /titles, texts and addresses take more than 2 MiB/,
    ],
  ])('names %s', (_what, contents, words) => {
    expect(() => checkSize(contents())).toThrow(words);
  });
});

describe('the names of the files of its packages', () => {
  it('are counted in bytes, so letters of three bytes count three times', () => {
    // Over in bytes and under in characters.
    const names = numbered(200).map((name) => long(name, '€', 200));
    expect(() => checkSize(playedOften(LESSONS, names))).toThrow(/names of the files/);
  });
});
