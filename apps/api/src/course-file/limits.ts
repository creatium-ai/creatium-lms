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
/** And of their names, with the folders in them. */
export const MAX_LISTED_BYTES = 20 * 1024 * 1024;

/** Of the manifests of all packages together. Each is read into memory as a whole. */
export const MAX_MANIFEST_BYTES = 20 * 1024 * 1024;

/**
 * Of all that lessons keep of these manifests, as JSON: whatever is in the row of a package and is
 * not said by the LMS itself. Each lesson is stored with its own.
 */
export const MAX_KEPT_BYTES = 20 * 1024 * 1024;
