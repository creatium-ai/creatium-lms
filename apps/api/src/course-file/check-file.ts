import { type ItemContentValues } from '@open-lms/db';
import { type CheckedLessonFile, checkLessonFiles } from './check-lesson-files.js';
import { checkH5p } from './check-h5p.js';
import { type CheckedPackage, checkPackages } from './check-packages.js';
import { type CheckedVideo, checkVideos, type TakenHere } from './check-videos.js';
import { checkWritten, type Written } from './check-written.js';
import { readCourse } from './check-course.js';
import { type Files } from './files.js';
import { COURSE_JSON, type CourseFile } from './format.js';
import { refusedFile } from './refused.js';

/** A whole course file that passed every check that can be made before anything is stored. */
export interface CheckedFile {
  tools?: ReadonlyMap<string, ItemContentValues>;
  course: CourseFile;
  files: Files;
  written: Written;
  packages: CheckedPackage[];
  /** Each file once, however many lessons play it. */
  videos: CheckedVideo[];
  /** Each PDF, Word file and slide deck once, however many lessons are it. */
  lessonFiles: CheckedLessonFile[];
  /** What the company stores more with it. */
  bytes: number;
}

/** A file nobody names could be anything, and would be lost without a word. */
function checkAllNamed(checked: Omit<CheckedFile, 'bytes'>) {
  const { files, course, written, packages, videos, lessonFiles } = checked;
  const films = videos.flatMap(({ content: { file, captions } }) => [
    file,
    ...captions.map((one) => one.file),
  ]);
  const lessons = lessonFiles.map(({ content }) => content.file);
  const named = new Set([COURSE_JSON, ...written.names, ...films, ...lessons]);
  const folders = new Set(packages.map(({ folder }) => folder));
  const inFolder = (name: string) => folders.has(name.split('/', 2).join('/'));
  const stray = files.listing.files.find(({ name }) => !named.has(name) && !inFolder(name));
  if (stray) {
    throw refusedFile(`A file in it is not part of the course "${course.title}"`, stray.name);
  }
}

const sum = (sizes: readonly number[]): number => sizes.reduce((all, size) => all + size, 0);

export async function checkFile(files: Files, here: TakenHere): Promise<CheckedFile> {
  const course = await readCourse(files);
  const written = await checkWritten(files, course);
  const packages = await checkPackages(files, course);
  checkH5p(packages, here);
  const videos = await checkVideos(files, course, here);
  const lessonFiles = checkLessonFiles(files, course, here.maxLessonFileBytes);
  const checked = { course, files, written, packages, videos, lessonFiles };
  checkAllNamed(checked);
  const films = videos.map(({ totalBytes }) => totalBytes);
  const uploads = packages.map(({ totalBytes }) => totalBytes);
  const lessons = lessonFiles.map(({ size }) => size);
  const bytes = sum([written.bytes, ...films, ...lessons, ...uploads]);
  return { ...checked, bytes };
}
