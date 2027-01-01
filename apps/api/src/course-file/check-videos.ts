import { isDeepStrictEqual } from 'node:util';
import { type Captions, checkCaptions } from './check-written.js';
import { type Files } from './files.js';
import { type ContentInFile, type CourseFile, lessonsOf } from './format.js';
import { refusedFile } from './refused.js';

const MIB = 1024 ** 2;

export type UploadedVideo = Extract<ContentInFile, { kind: 'video-file' }>;

export interface CheckedVideo {
  /** What the first lesson that plays it says of it. */
  content: UploadedVideo;
  size: number;
  captions: Captions[];
  /** What it takes in storage, with its captions. */
  totalBytes: number;
}

/** What this install takes, which is set for each. */
export interface TakenHere {
  maxVideoBytes: number;
  /** Of a PDF, Word file or slide deck. */
  maxLessonFileBytes: number;
  /** Whether H5P content can be played. */
  playsH5p?: boolean;
}

const tooLarge = (size: number, { maxVideoBytes }: TakenHere, name: string) => {
  const [has, takes] = [Math.ceil(size / MIB), Math.floor(maxVideoBytes / MIB)];
  const text = `The video in this file has ${has} MiB. This LMS takes videos of up to ${takes} MiB.`;
  return refusedFile(text, name);
};

const NOT_ALIKE = 'The lessons that play this video give it different names or captions';

/** Its name and captions are kept with the file, so all who play it have to say the same of it. */
function eachOnce(course: CourseFile): UploadedVideo[] {
  const byFile = new Map<string, UploadedVideo>();
  for (const { content } of lessonsOf(course)) {
    if (content.kind !== 'video-file') {
      continue;
    }
    const { file, completionPercent } = content;
    const first = byFile.get(file) ?? content;
    if (!isDeepStrictEqual({ ...first, completionPercent }, content)) {
      throw refusedFile(NOT_ALIKE, file);
    }
    byFile.set(file, first);
  }
  return [...byFile.values()];
}

async function readVideo(files: Files, content: UploadedVideo): Promise<CheckedVideo> {
  const size = files.sizeOf(content.file);
  const captions = await checkCaptions(files, content);
  const totalBytes = captions.reduce((sum, { bytes }) => sum + bytes, size);
  return { content, size, captions, totalBytes };
}

/** Checks every uploaded video and its captions. What is in a video is looked at once it is stored. */
export async function checkVideos(
  files: Files,
  course: CourseFile,
  here: TakenHere,
): Promise<CheckedVideo[]> {
  const videos = eachOnce(course);
  for (const { file } of videos) {
    const size = files.sizeOf(file);
    if (size > here.maxVideoBytes) {
      throw tooLarge(size, here, file);
    }
  }
  const read: CheckedVideo[] = [];
  for (const video of videos) {
    read.push(await readVideo(files, video));
  }
  return read;
}
