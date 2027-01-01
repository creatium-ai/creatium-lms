import { fileOfHref } from '@open-lms/db';
import { cmi5 } from '@open-lms/standards';
import { jsonBytes } from '../http/json-bytes.js';
import { type Launchable, type PackageManifest } from '../scorm/package/import.js';
import { type PackageLimits } from '../scorm/package/limits.js';
import { refuseManifest } from '../scorm/package/manifest-text.js';
import { refuse } from '../scorm/package/problems.js';
import { shortTitle } from '../scorm/package/title.js';

const COURSE_STRUCTURE = 'cmi5.xml';
/** Of the structure of one course as JSON, as it is stored. */
export const MAX_STRUCTURE_BYTES = 5 * 1024 * 1024;

/** A cmi5 package's course structure. `launchFile` is null for an AU on a web site of its own. */
export interface Cmi5Contents extends Launchable {
  title: string;
  course: cmi5.Cmi5Course;
  warnings: string[];
}

/** The one AU this server launches. */
export function onlyAu<Au>({ aus }: { aus: readonly Au[] }): Au {
  if (aus.length > 1) {
    refuse('multi_au_unsupported', 'The course has more than one AU; only one is supported');
  }
  return aus[0];
}

const fileOf = ({ location }: cmi5.Cmi5Au): string | null =>
  location.kind === 'package' ? fileOfHref(location.href) : null;

const textOf = (title: readonly cmi5.Cmi5LangString[]): string | undefined =>
  title.find(({ text }) => text !== '')?.text;

function checkSize(course: cmi5.Cmi5Course): void {
  if (jsonBytes(course) > MAX_STRUCTURE_BYTES) {
    refuse(
      'manifest_too_large',
      `The course in ${COURSE_STRUCTURE} takes more than the ${MAX_STRUCTURE_BYTES / 1024 ** 2} MiB it may have when it is stored. Export it again with shorter texts or fewer blocks, or split it into smaller courses.`,
      COURSE_STRUCTURE,
    );
  }
}

function readCourseStructure(
  xml: string,
  { maxManifestLength: maxLength }: PackageLimits,
): Cmi5Contents {
  const result = cmi5.readCmi5CourseStructure(xml, { maxLength });
  if (!result.ok) {
    const errors = result.problems.filter((problem) => problem.severity === 'error');
    return refuseManifest(errors, COURSE_STRUCTURE, maxLength);
  }
  const { course, warnings } = result;
  const au = onlyAu(course);
  checkSize(course);
  return {
    title: shortTitle(textOf(course.title) ?? textOf(au.title) ?? course.id),
    course,
    launchFile: fileOf(au),
    warnings: [...new Set(warnings.map((warning) => warning.code))],
  };
}

export const CMI5_MANIFEST: PackageManifest<Cmi5Contents> = {
  name: COURSE_STRUCTURE,
  read: readCourseStructure,
};
