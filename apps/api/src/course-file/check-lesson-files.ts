import { type Files } from './files.js';
import { type CourseFile, type ItemContentInFile, lessonsOf } from './format.js';
import { refusedFile } from './refused.js';

const MIB = 1024 ** 2;

/** A lesson that is an uploaded PDF, Word file or slide deck. */
export type UploadedFile = Extract<ItemContentInFile, { kind: 'file' }>;

export interface CheckedLessonFile {
  content: UploadedFile;
  size: number;
}

const tooLarge = (size: number, maxBytes: number, { file, name }: UploadedFile) => {
  const [has, takes] = [Math.ceil(size / MIB), Math.floor(maxBytes / MIB)];
  const text = `The file "${name}" has ${has} MiB. This LMS takes lesson files of up to ${takes} MiB.`;
  return refusedFile(text, file);
};

/** Its name is kept with the file, so all lessons that are this file have to say the same. */
function eachOnce(course: CourseFile): UploadedFile[] {
  const byFile = new Map<string, UploadedFile>();
  for (const { content } of lessonsOf(course)) {
    if (content.kind !== 'file') {
      continue;
    }
    const first = byFile.get(content.file) ?? content;
    if (first.name !== content.name) {
      throw refusedFile('The lessons that are this file give it different names', content.file);
    }
    byFile.set(content.file, first);
  }
  return [...byFile.values()];
}

/** The size of every lesson file. What each is, is looked at once it is stored, as in an upload. */
export const checkLessonFiles = (
  files: Files,
  course: CourseFile,
  maxBytes: number,
): CheckedLessonFile[] =>
  eachOnce(course).map((content) => {
    const size = files.sizeOf(content.file);
    if (size > maxBytes) {
      throw tooLarge(size, maxBytes, content);
    }
    return { content, size };
  });
