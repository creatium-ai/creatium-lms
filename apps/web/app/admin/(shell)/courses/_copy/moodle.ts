import type { MoodleLeftOut } from '@open-lms/contracts';
import { FILE_COPY } from './course-file';

export const FROM_MOODLE = 'From Moodle';
export const MOODLE_TITLE = 'Course from Moodle';

/** Making a course from the backup of one in Moodle. */
export const MOODLE_COPY = {
  ...FILE_COPY,
  title: MOODLE_TITLE,
  lead: 'Choose the backup of a Moodle course to make a new draft. Sections become modules. Pages, texts, links, videos and PDF, Word and PowerPoint files become lessons. Learners and their results are never read.',
  label: 'Moodle backup',
  hint: 'An .mbz file of up to 512 MB once unpacked. Make it in Moodle without enrolled users.',
  drop: 'Drag a Moodle backup here',
  accept: '.mbz,.zip,application/vnd.moodle.backup',
  notZip: (fileName: string): string =>
    `${fileName} is not a Moodle backup. Choose the .mbz file that Moodle made of a course.`,
  noLessons:
    'It has no lessons yet: nothing in the backup could become one. Add content before you publish it.',
  checking: {
    title: 'Making the course',
    body: 'Everything is sent. The LMS now reads the backup and saves what it can use.',
  },
} as const;

/** What was left out, in the order it is told: first what has to be made again. */
export const WHY: Readonly<Record<MoodleLeftOut['why'], string>> = {
  activity: 'These activities are not in the course, because this LMS has nothing like them:',
  file_type: 'These files are of a type that cannot be a lesson:',
  too_large: 'These files are larger than this LMS takes:',
  missing: 'These files are named in the backup, but are not in it:',
  address: 'These links do not go to a web page:',
  empty: 'These had nothing in them to show:',
  too_long: 'These are too long for one page:',
  no_place: 'There was no more room for these. A course holds up to 50 modules and 200 lessons:',
  parts: 'These are in the course, without some pictures, links, media or words:',
  restriction:
    'These were limited to some people or days in Moodle. What is here of them is open to everyone in the course:',
};

const KINDS: Readonly<Record<string, string>> = {
  assign: 'assignment',
  bigbluebuttonbn: 'BigBlueButton',
  data: 'database',
  h5pactivity: 'H5P',
  hvp: 'H5P',
  imscp: 'IMS package',
  lti: 'outside tool',
  scorm: 'SCORM package',
};
const kindText = (kind: string): string =>
  Object.hasOwn(KINDS, kind) ? (KINDS[kind] ?? kind) : kind;

/** One thing that was left out, and where it was. */
export function leftOutText({ title, kind, section, why }: MoodleLeftOut): string {
  const what = why === 'activity' ? `${title} (${kindText(kind)})` : title;
  return section === null || kind === 'section' ? what : `${what}, in ${section}`;
}

export const moreLeftOut = (count: number): string => `And ${count} more.`;
