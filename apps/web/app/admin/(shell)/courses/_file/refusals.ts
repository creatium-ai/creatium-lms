import { answerOf, H5P_OFF } from '../_package/refusals';
import type { NotStored } from '../_package/refusal-of';
import type { FileProblem } from './look';

const AGAIN = 'Download it again, then choose that file.';
const NOT_ZIP = `It is not a zip, or it is damaged. ${AGAIN}`;
const NOT_COURSE = 'It is not a file that was downloaded from a course on this kind of LMS.';
const TOO_BIG = 'It is over 512 MB, which is more than this LMS takes.';

const LOOK: Readonly<Partial<Record<FileProblem, string>>> = {
  empty: 'It is empty. Choose another file.',
  too_big: TOO_BIG,
  not_zip: NOT_ZIP,
  folder:
    'The course is inside a folder in this zip. Open that folder, select everything in it, and zip that instead.',
  package:
    'It is a SCORM or cmi5 package, not the file of a course. Make a course, then upload the package to it.',
  not_course: NOT_COURSE,
};
export const lookText = (problem: FileProblem): string =>
  LOOK[problem] ?? answerOf('file_unreadable');

const ANSWERS: Readonly<Record<string, string>> = {
  forbidden: 'You can no longer make courses. Your roles may have changed.',
  content_unavailable:
    'It has uploads in it, and those are not set up on this LMS. Ask the person who runs it to set them up.',
  too_many_requests: 'Other files are being uploaded right now. Try again in a few minutes.',
  conflict:
    'It made a course before, and that has been deleted since. Choose the file again to make a new one.',
};
const LOST_AFTER =
  'The course may be in your list already. Choose the same file again on this page so you do not get the course twice. If you leave or reload, check Courses before trying again.';

const VIDEO_REFUSED =
  'The video in it is damaged, or larger than this LMS takes. Ask the person who runs the LMS how large a video may be.';

const NEWER = 'course.json.version';
/** What the API says instead of a place: all of the file, or all of its packages. */
const WHOLE_FILE = 'file';
const ALL_PACKAGES = 'packages';
const NO_H5P = 'h5p_not_set_up';
const TOO_MUCH =
  'Its packages have more lessons, files or details together than one course may have. Use fewer packages, or smaller ones.';
/** A name in a zip can be very long. It helps nobody then. */
const MAX_PLACE = 255;

const LESSON = /^course\.json\.modules\.(\d+)\.lessons\.(\d+)\./;
const VIDEO = /^videos\/[^/]+\.(?:mp4|webm)$/;

function placeOf(problem: string): string {
  const [, module, lesson] = LESSON.exec(problem) ?? [];
  return module && lesson ? `module ${Number(module) + 1}, lesson ${Number(lesson) + 1}` : problem;
}

function refusedText([problem = '']: readonly string[]): string {
  if (problem === NEWER) {
    return 'It is from a newer version of the LMS. Ask the person who runs this one to update it.';
  }
  if (VIDEO.test(problem)) {
    return VIDEO_REFUSED;
  }
  if (problem === ALL_PACKAGES) {
    return TOO_MUCH;
  }
  if (problem === NO_H5P) {
    return `It has H5P content in it. ${H5P_OFF}`;
  }
  const changed = `Something in it is not as it should be. ${AGAIN}`;
  const hasPlace = problem !== '' && problem !== WHOLE_FILE && problem.length <= MAX_PLACE;
  return hasPlace ? `${changed} What is wrong is in ${placeOf(problem)}.` : changed;
}

export type End = NotStored & { allSent: boolean };

/** The server can fail after saving, even if the last progress event never arrived. */
export const isUnclear = ({ code, allSent }: End): boolean =>
  code === 'internal' || (allSent && (code === 'unreachable' || code === 'unexpected'));

/** What only one kind of file is told. */
interface OwnWords {
  refused: (problems: readonly string[]) => string;
  tooBig: string;
}

/** Why no course was made, in words of our own. */
export function refusalText(
  end: End,
  { refused, tooBig }: OwnWords = { refused: refusedText, tooBig: TOO_BIG },
): string {
  const { code, problems, limit } = end;
  if (code === 'package_refused') {
    return refused(problems);
  }
  if (code === 'payload_too_large') {
    return tooBig;
  }
  if (isUnclear(end)) {
    return LOST_AFTER;
  }
  return Object.hasOwn(ANSWERS, code) ? (ANSWERS[code] ?? '') : answerOf(code, limit);
}
