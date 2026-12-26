import { type CheckedPackage, checkPackages } from './check-packages.js';
import { type Captions, checkWritten, readCaptions, type Written } from './check-written.js';
import { readCourse } from './check-course.js';
import { type Files } from './files.js';
import { type ContentInFile, COURSE_JSON, type CourseFile } from './format.js';
import { refusedFile } from './refused.js';

export type UploadedVideo = Extract<ContentInFile, { kind: 'video-file' }>;

/** A whole course file that passed every check that can be made before anything is stored. */
export interface CheckedFile {
  course: CourseFile;
  files: Files;
  written: Written;
  packages: CheckedPackage[];
  video?: { content: UploadedVideo; size: number; captions: Captions[] };
  /** What the company stores more with it. */
  bytes: number;
}

/** A file nobody names could be anything, and would be lost without a word. */
function checkAllNamed({ files, course, written, packages, video }: Omit<CheckedFile, 'bytes'>) {
  const captions = video?.content.captions.map(({ file }) => file) ?? [];
  const named = new Set([COURSE_JSON, ...written.names, ...captions, video?.content.file]);
  const folders = new Set(packages.map(({ folder }) => folder));
  const inFolder = (name: string) => folders.has(name.split('/', 2).join('/'));
  const stray = files.listing.files.find(({ name }) => !named.has(name) && !inFolder(name));
  if (stray) {
    throw refusedFile(`A file in it is not part of the course "${course.title}"`, stray.name);
  }
}

async function readVideo(files: Files, { content }: CourseFile): Promise<CheckedFile['video']> {
  if (content?.kind !== 'video-file') {
    return undefined;
  }
  const size = files.sizeOf(content.file);
  return { content, size, captions: await readCaptions(files, content) };
}

const sum = (sizes: readonly number[]): number => sizes.reduce((all, size) => all + size, 0);

export async function checkFile(files: Files): Promise<CheckedFile> {
  const course = await readCourse(files);
  const written = await checkWritten(files, course);
  const packages = await checkPackages(files, course);
  const video = await readVideo(files, course);
  const checked = { course, files, written, packages, ...(video && { video }) };
  checkAllNamed(checked);
  const captions = video?.captions.map(({ vtt }) => Buffer.byteLength(vtt)) ?? [];
  const uploads = packages.map(({ totalBytes }) => totalBytes);
  const bytes = sum([written.bytes, video?.size ?? 0, ...captions, ...uploads]);
  return { ...checked, bytes };
}
