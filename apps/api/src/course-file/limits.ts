import { COURSE_FILE_MAX_BYTES } from '@open-lms/contracts';
import { DEFAULT_LIMITS, type PackageLimits } from '../scorm/package/limits.js';

/** `packages/999/` comes before the name a file has in its package. */
const PACKAGE_FOLDER_BYTES = 16;
const PACKAGE_FOLDERS = 2;

/** The largest file of a course, on its way out and in: what the LMS exports it also takes back. */
export const COURSE_FILE_LIMITS: PackageLimits = {
  ...DEFAULT_LIMITS,
  maxUploadBytes: COURSE_FILE_MAX_BYTES,
  maxFiles: 20_000,
  maxNameBytes: DEFAULT_LIMITS.maxNameBytes + PACKAGE_FOLDER_BYTES,
  maxNameSegments: DEFAULT_LIMITS.maxNameSegments + PACKAGE_FOLDERS,
};

/** Bytes of `course.json`: two hundred lessons with the longest texts and addresses fit. */
export const MAX_COURSE_JSON = 2 * 1024 * 1024;

/** Of a lesson in the manifest of its package. A longer one is left out: the order then says it. */
export const MAX_IDENTIFIER = 255;
/** As JSON, with its name: a character takes three bytes at most, or two with a backslash. */
export const MAX_IDENTIFIER_BYTES = 3 * MAX_IDENTIFIER + 20;

/** Each lesson of a package has a list of all its files. This is over all of them together. */
export const MAX_LISTED_FILES = 200_000;

/**
 * Of the manifests of all packages together, see `manifestBytes`, and of what the lessons of SCORM
 * packages keep of them. Each is read as a whole, and what is kept stays in memory until the course
 * is made. Three imports at once have to fit in the heap of an API with 512 MiB.
 */
export const MAX_MANIFEST_BYTES = 20 * 1024 * 1024;
