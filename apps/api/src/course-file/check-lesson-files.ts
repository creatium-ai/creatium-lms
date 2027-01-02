import { type Files } from './files.js';
import { type CourseFile, lessonsOf, type NamedFile } from './format.js';
import { refusedFile } from './refused.js';

const MIB = 1024 ** 2;

export interface CheckedLessonFile {
  content: NamedFile;
  size: number;
}

const tooLarge = (size: number, maxBytes: number, { file, name }: NamedFile) => {
  const [has, takes] = [Math.ceil(size / MIB), Math.floor(maxBytes / MIB)];
  const text = `The file "${name}" has ${has} MiB. This LMS takes lesson files of up to ${takes} MiB.`;
  return refusedFile(text, file);
};

/** Its name is kept with the file, so all lessons that are this file have to say the same. */
function eachOnce(course: CourseFile): NamedFile[] {
  const byFile = new Map<string, NamedFile>();
  const all = lessonsOf(course).flatMap(({ content }) =>
    content.kind === 'file' ? [content, ...(content.more ?? [])] : [],
  );
  for (const content of all) {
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
