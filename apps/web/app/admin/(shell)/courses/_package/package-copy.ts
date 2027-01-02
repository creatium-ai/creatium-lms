import { ownName, placeName } from '../../../../_api/module-name';
import { CONTENT_PACKAGE, H5P_LABEL } from '../_copy/kinds';
import { readableSize } from '../_upload/amounts';
import type { AddedLessons } from './lessons';
import type { AddedPackage } from './send';

/** The player of H5P loads nothing from other sites. */
const NOT_FROM_OUTSIDE = 'Videos from YouTube or other sites do not play inside H5P.';

export const PACKAGE_COPY = {
  upload: 'Upload a package',
  replace: 'Replace the package',
  lead: 'Choose the zip or .h5p file your course tool made. It is kept on this LMS.',
  replaceLead:
    'People in the middle of the course finish on the package they started with. Everyone else gets the new one.',
  itemLead: (item: string): string =>
    `“${item}” keeps its name and its place. People in the middle of it finish on the package they started with. Everyone else gets the new one.`,
  overLink: 'This replaces the link the course opens now.',
  overVideo: 'This replaces the video the course plays now.',
  overOther: 'This replaces what the course opens now.',
  published: 'This course is published, so learners get the new package as soon as it is added.',
  offTitle: 'Packages are not set up on this LMS',
  offBody: 'Ask the person who runs it to set them up.',
  unreadTitle: 'This course could not be read',
  unreadBody:
    'We cannot see which package it has now, so you cannot upload one yet. Try again in a moment.',
  file: 'Package file',
  hint:
    'A zip for SCORM 1.2, SCORM 2004, cmi5 or IMS content, or an .h5p file, up to 512 MB, with one lesson in it. ' +
    NOT_FROM_OUTSIDE,
  moduleHint:
    'A zip for SCORM 1.2, SCORM 2004, cmi5 or IMS content, or an .h5p file, up to 512 MB. ' +
    NOT_FROM_OUTSIDE,
  drop: 'Drag the file here',
  choose: 'Choose a file',
  notZip: (fileName: string): string =>
    `${fileName} is not a zip or an .h5p file. Choose the file your course tool made.`,
  looking: 'Looking inside the file',
  saving: 'Saving your changes first',
  stayHere: 'Keep this page open until it is done. If you leave, you start again.',
  stalled:
    'The upload has stopped moving. Check your connection, then try again. The file is sent from the start.',
  retry: 'Try again',
  cancel: 'Cancel upload',
  cancelled: 'Upload canceled.',
  next: 'Ready for another lesson.',
  leaving: {
    sending: {
      title: 'Leave while the package is being sent?',
      message: 'Sending stops when you leave, and nothing is kept. The course stays as it is.',
    },
    checking: {
      title: 'Leave before the check is done?',
      message:
        'The package may still be added to the course, but you will not see whether it was, or why not.',
    },
  },
  leave: 'Leave',
  closing: {
    sending: {
      title: 'Stop sending the package?',
      message: 'Nothing of it is kept. What you changed before is saved.',
    },
    checking: {
      title: 'Close before the check is done?',
      message: 'The package may still be added, but you will not see whether it was, or why not.',
    },
  },
  close: 'Close anyway',
  stay: 'Stay here',
  checkingTitle: 'Checking the package',
  checkingBody: 'Everything is sent. The LMS now unpacks it and checks that it can be played.',
  doneTitle: 'The package is in the course',
  toCourse: 'Go to the course',
  refused: (fileName: string): string => `${fileName} was not added`,
  unconfirmed: 'We couldn’t confirm the upload',
  replaced: {
    changed:
      'Someone else changed the package here while you had this open, so theirs is still there.',
    kept: (fileName: string): string => `${fileName} is still chosen.`,
    look: 'Look again',
    nowTitle: 'What is there now',
    now: (title: string, added: string): string => `“${title}”, added on ${added}.`,
    none: 'No package. Someone else put something else there.',
    unread: 'The course could not be read just now. Try again in a moment.',
    goneCourse: 'This course has modules now. Open the course, and add the package to one of them.',
    goneLesson: 'This lesson is no longer there. Someone may have removed it.',
    replace: 'Replace it anyway',
  },
  worthKnowing: 'Worth knowing',
  rules:
    'This package has rules about order and scoring that this LMS does not apply. Learners can open it and finish it.',
  technical: 'Technical details',
  technicalLead: 'Notes for whoever made the package:',
} as const;

/** The page before the upload, which names what the package becomes. */
const count = (files: number): string => (files === 1 ? '1 file' : `${files} files`);

const STANDARD = {
  '1.2': 'SCORM 1.2',
  '2004': 'SCORM 2004',
  ims: CONTENT_PACKAGE,
  h5p: H5P_LABEL,
  h5p_silent: H5P_LABEL,
} as const;

function standardOf(added: AddedPackage): string {
  if (!('scormVersion' in added)) {
    return 'cmi5';
  }
  return STANDARD[added.scormVersion];
}

/** "SCORM 2004, 12 files, 3 MB unpacked". */
export function aboutPackage(added: AddedPackage): string {
  return `${standardOf(added)}, ${count(added.fileCount)}, ${readableSize(added.totalBytes)} unpacked`;
}

const MOST_NAMED = 3;

export const lessonsTitle = ({ count: lessons }: AddedLessons): string =>
  `${lessons} lessons are in the course`;

const named = ({ title, place }: AddedLessons['modules'][number]): string =>
  ownName(title) ? `“${title}”` : placeName(place);

/** "In the modules Basics, Tools and Rules." */
export function lessonsPlace({ modules }: AddedLessons): string {
  if (modules.length > MOST_NAMED) {
    return `In ${modules.length} modules, in the order of the package.`;
  }
  const names = new Intl.ListFormat('en-US').format(modules.map(named));
  const [first, ...others] = modules;
  if (first && others.length === 0) {
    return ownName(first.title) ? `In the module ${names}.` : `In ${names}.`;
  }
  return `In the modules ${names}.`;
}

export const versionText = (version: number): string =>
  `Version ${version} of the package. People in the middle of an earlier one finish on that.`;
