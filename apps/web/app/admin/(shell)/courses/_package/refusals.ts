import {
  companyLimitMessage,
  MAX_COURSE_ITEMS,
  MAX_COURSE_MODULES,
  MAX_MODULE_ITEMS,
  type CompanyLimitKind,
} from '@open-lms/contracts';
import { CHANGED_MESSAGE, CLOSED_MESSAGE } from '../../../_ui/state-copy';
import type { PackageProblem } from './look';

const AGAIN = 'Export it again from the tool that made it.';
const H5P_AGAIN =
  'Download it again as an .h5p file from the tool that made it, not from an older copy.';
export const H5P_OFF =
  'H5P content is not set up on this LMS. Ask the person who runs it to set it up.';
const NO_MANIFEST =
  'It has no imsmanifest.xml, cmi5.xml or h5p.json at its top level, so it is not a package this LMS can play. Export the course for SCORM 1.2, SCORM 2004, cmi5, IMS content or H5P.';
const TOO_BIG = 'It is over 512 MB. Make its videos and images smaller, then export it again.';
const NOT_ZIP = 'It is not a zip, or it is damaged. Export the package again, then choose that.';
const ONE_AU =
  'It holds more than one lesson, and this LMS plays cmi5 packages with one. Export the course for SCORM, or export each lesson on its own.';
const ONE_PLACE =
  'It holds more than one lesson, and there is room for one here. Add it to a module of a course: each lesson then gets a place of its own.';
const ONE_ITEM =
  'It holds more than one lesson, so it cannot take the place of this one. Add the package to a module instead, then remove the lesson it replaces.';
const UNREADABLE =
  'It cannot be read. It may have been moved or changed, or its drive was removed.';

const LOOK: Readonly<Record<PackageProblem, string>> = {
  empty: 'It is empty. Choose another file.',
  too_big: TOO_BIG,
  unreadable: UNREADABLE,
  not_zip: NOT_ZIP,
  folder:
    'The package is inside a folder in this zip. Open that folder, select everything in it, and zip that instead.',
  not_package: NO_MANIFEST,
};
export const ONLY_SCORM = 'It is a cmi5 package. In a page, only a SCORM package plays.';
export const lookText = (problem: PackageProblem): string => LOOK[problem];

/** The API's codes for what is wrong with a package. */
const PROBLEMS: Readonly<Record<string, string>> = {
  not_a_zip: NOT_ZIP,
  too_large: TOO_BIG,
  too_many_files: 'It holds more than 10,000 files. Export it with fewer.',
  too_large_unpacked:
    'It is over 2 GB once unpacked. Make its videos and images smaller, then export it again.',
  file_too_large: 'One of its files is over 512 MB. Make that file smaller, then export it again.',
  zip_bomb: `It unpacks to far more than its size. ${AGAIN}`,
  unsafe_path:
    'One of its files has a name this LMS cannot store. A name cannot hold signs such as : * ? or be very long. Rename the file, then export it again.',
  duplicate_path:
    'Two of its files have the same name, or one that differs only in capitals. Rename one, then export it again.',
  unsafe_file_type:
    'It holds a shortcut or a special file. A package can only hold ordinary files.',
  unsupported_entry:
    'It has a password, or was zipped in a way this LMS cannot open. Make an ordinary zip without a password.',
  no_manifest: NO_MANIFEST,
  manifest_too_large: `The file that describes the course is too large. ${AGAIN}`,
  manifest_invalid: `The file that describes the course has mistakes in it. ${AGAIN}`,
  launch_file_missing: `The page the course starts from is not in it. ${AGAIN}`,
  scorm_version_unsupported:
    'It is for a version of SCORM this LMS does not play. Export it for SCORM 1.2 or SCORM 2004.',
  multi_sco_unsupported: ONE_PLACE,
  multi_au_unsupported: ONE_AU,
  too_many_lessons:
    'It has too many lessons and files for one upload. Split it into smaller packages, and add them one by one.',
  too_many_modules: `Its folders become modules, and a course holds up to ${MAX_COURSE_MODULES}. Export it with fewer folders, or make a new course for it.`,
  h5p_file_type:
    'It holds a file that does not belong in H5P content, such as a web page. Download it again from the tool that made it.',
  h5p_library_missing: `It does not hold everything it needs to play. ${H5P_AGAIN}`,
  h5p_not_set_up: H5P_OFF,
  no_sco:
    'Nothing in it reports progress, so the LMS could not tell when someone has finished. Turn on tracking in the tool that made it, then export it again.',
};

const LOST_AFTER =
  'No clear answer came back, so the package may be in the course already. Look at the course before you try again.';
const MODULE_LOST =
  'The package may already be in the course. Review the course before uploading again.';

const ANSWERS: Readonly<Record<string, string>> = {
  payload_too_large: TOO_BIG,
  over_limit:
    'It is over the size this LMS lets through. Ask the person who runs it to raise the limit for uploads to 512 MB.',
  package_refused: `This LMS cannot play it. ${AGAIN}`,
  not_found: 'This course is no longer there. Someone may have deleted it.',
  unauthenticated:
    'Your session has ended. Sign in again in another tab, then choose the file again here.',
  auth_unavailable:
    'Your sign-in could not be checked just now, so nothing was added. Try again in a minute.',
  company_closed: CLOSED_MESSAGE,
  company_changed: CHANGED_MESSAGE,
  forbidden: 'You can no longer change this course. Your roles may have changed.',
  content_unavailable:
    'Packages are not set up on this LMS. Ask the person who runs it to set them up.',
  storage_unavailable:
    'The LMS could not store the file, so nothing was added. Its storage may be full: ask an admin to make room, then try again.',
  too_many_requests: 'Other packages are being uploaded right now. Try again in a few minutes.',
  unreachable: 'The LMS could not be reached. Check your connection, then try again.',
  file_unreadable: UNREADABLE,
};
const UNKNOWN = 'Something went wrong on our side. Try again in a moment.';

const KIND_FIXED =
  'A course keeps its type once people have started it, and people may have started this one. Make a new course for the package. If nobody has started it, try again in a moment.';
const ITEM_KIND_FIXED =
  'A lesson keeps its type once people have opened it, and people may have opened this one. Add the package to the module as a new lesson. If nobody has opened it, try again in a moment.';
const BUSY = 'Someone else is changing this course right now. Try again in a moment.';

export interface Refusal {
  code: string;
  limit?: number;
  problems: readonly string[];
  /** The course opens something of another type now. */
  changesType: boolean;
  /** Every byte had gone, so the LMS may have done the work without being heard. */
  allSent: boolean;
  /** What the package was sent to. */
  into: 'course' | 'module' | 'item';
}

type Into = Refusal['into'];

const CONFLICT: Readonly<Record<Into, string>> = {
  course: KIND_FIXED,
  module: BUSY,
  item: ITEM_KIND_FIXED,
};

/** The same codes, where they mean something else for a place in a course. */
const IN_PLACE: Readonly<Record<Into, Readonly<Record<string, string>>>> = {
  course: {},
  module: {
    not_found: 'This module is no longer there. Someone may have removed it, or the course.',
    modules_changed: 'The course changed. Review the course before uploading again.',
    module_full: `There is no room for it: a module holds up to ${MAX_MODULE_ITEMS} lessons. Add it to another module, or split it into smaller packages.`,
    course_full: `There is no room for it: a course holds up to ${MAX_COURSE_ITEMS} lessons. Add it to another course.`,
  },
  item: {
    not_found: 'This lesson is no longer there. Someone may have removed it, or the course.',
  },
};

const known = (texts: Readonly<Record<string, string>>, code: string): string | undefined =>
  Object.hasOwn(texts, code) ? texts[code] : undefined;

const LIMIT_OF: Readonly<Partial<Record<string, CompanyLimitKind>>> = {
  company_storage_limit: 'storage',
  company_categories_limit: 'categories',
};

/** What an answer says that means the same for every file that is sent. */
export function answerOf(code: string, limit?: number): string {
  const kind = LIMIT_OF[code];
  return kind && limit ? companyLimitMessage(kind, limit) : (known(ANSWERS, code) ?? UNKNOWN);
}

function answerText({ code, limit, changesType, allSent, into }: Refusal): string {
  if (code === 'conflict') {
    return changesType ? CONFLICT[into] : BUSY;
  }
  if ((allSent || into === 'module') && (code === 'unreachable' || code === 'unexpected')) {
    return into === 'module' ? MODULE_LOST : LOST_AFTER;
  }
  return known(IN_PLACE[into], code) ?? answerOf(code, limit);
}

export function publishedMeanwhile(
  into: Into,
  { code, problems }: Pick<Refusal, 'code' | 'problems'>,
) {
  return into === 'module' && code === 'conflict' && problems.includes('wasPublished');
}

/** The library of an H5P file that is not in it: "H5P.Question-1.5". */
const LIBRARY = /^h5p_library_missing\/(\w[\w.-]{0,99})-(\d{1,6}\.\d{1,6})$/;

function problemText(texts: Readonly<Record<string, string>>, problem: string): string | undefined {
  const [, name, version] = LIBRARY.exec(problem) ?? [];
  if (name && version) {
    return `It does not hold ${name} ${version}, which it needs to play. ${H5P_AGAIN}`;
  }
  return known(texts, problem.split('/', 1)[0] ?? '');
}

/** Why a package was not added, each reason once, in words of our own. */
export function refusalTexts(refusal: Refusal): string[] {
  if (publishedMeanwhile(refusal.into, refusal)) {
    return ['The course was published. Review the course before uploading again.'];
  }
  const texts =
    refusal.into === 'item' ? { ...PROBLEMS, multi_sco_unsupported: ONE_ITEM } : PROBLEMS;
  const named = refusal.problems.flatMap((problem) => problemText(texts, problem) ?? []);
  return named.length > 0 ? [...new Set(named)] : [answerText(refusal)];
}

/** Library uploads share ZIP diagnostics but have no course or lesson to replace. */
const LIBRARY_ANSWERS: Readonly<Record<string, string>> = {
  forbidden: 'You can no longer add to this library.',
  not_found: 'This LMS does not accept packages in the library yet.',
  conflict: 'The upload no longer matches what is in this library. Choose the file again.',
};

export function libraryRefusalTexts(
  code: string,
  problems: readonly string[],
  limit?: number,
): string[] {
  const named = problems.flatMap((problem) => problemText(PROBLEMS, problem) ?? []);
  if (named.length > 0) {
    return [...new Set(named)];
  }
  return [known(LIBRARY_ANSWERS, code) ?? answerOf(code, limit)];
}
