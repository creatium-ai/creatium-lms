import { COURSE_FILE_MAX_BYTES } from '@open-lms/contracts';
import { zipNames } from '../_package/zip-names';

export type FileProblem =
  'empty' | 'too_big' | 'unreadable' | 'not_zip' | 'folder' | 'package' | 'not_course';

const COURSE = 'course.json';
const IN_A_FOLDER = /^[^/]+\/course\.json$/;
const PACKAGES = ['imsmanifest.xml', 'cmi5.xml', 'h5p.json'];

function problemIn(names: readonly string[]): FileProblem | null {
  if (names.includes(COURSE)) {
    return null;
  }
  if (names.some((name) => IN_A_FOLDER.test(name))) {
    return 'folder';
  }
  return PACKAGES.some((name) => names.includes(name)) ? 'package' : 'not_course';
}

/** Why a file cannot be the file of a course, before any of it is sent. Null: it may be one. */
export async function lookAtFile(file: File): Promise<FileProblem | null> {
  if (file.size === 0) {
    return 'empty';
  }
  if (file.size > COURSE_FILE_MAX_BYTES) {
    return 'too_big';
  }
  try {
    const names = await zipNames(file);
    return names === null ? 'not_zip' : problemIn(names);
  } catch {
    return 'unreadable';
  }
}
