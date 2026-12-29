import { CHOICE_EXPIRED } from '@open-lms/contracts';
import { fileGone, notInLibrary, pageChanged, toolRefused, toolsOff } from '../_copy/reasons';
import { quoted } from '../_modules/editor-copy';
import type { Step } from './steps';
import type { SaveProblem } from './useSaveCourse';

export const STEP_NAME: Readonly<Record<Step, string>> = {
  details: 'Details',
  content: 'Content',
  preview: 'Review and publish',
};

/** The end of a name that the smallest phones have no room for beside the close button. */
export const NAME_END: Partial<Record<Step, string>> = { preview: ' and publish' };

export const stepCount = (at: number, of: number): string => `Step ${at} of ${of}`;

export const NEW_COPY = {
  draftFirst: 'The course is saved as a draft first.',
  steps: 'Steps',
  detailsTitle: 'Name your course',
  detailsLead: 'You can change all of this later.',
  contentLead: 'Drag to change the order.',
  untitled: 'Untitled course',
  cancel: 'Cancel',
  back: 'Back',
  toContent: 'Next: add content',
  toPreview: 'Next: review',
  addContent: 'Add content',
  editDetails: 'Edit details',
  editContent: 'Edit content',
  draft: { full: 'Save as draft', short: 'Save draft' },
  saveLive: 'Save live changes',
  publish: 'Publish',
  close: 'Leave this course',
  leaveTitle: 'Leave without saving?',
  leaveBody: 'What you typed for this course is not saved yet, and it will be lost.',
  leaveMadeBody:
    'The course is in your list as a draft. What you changed since then is not saved, and it will be lost.',
  leave: 'Leave',
  stay: 'Stay here',
  possiblySaved:
    'This course may already be in your list as a draft. Saving again goes on with that one.',
  halfSaved: 'This course is in your list as a draft. Saving again goes on with that one.',
  publishedSinceAdded:
    'This course was published since it was added. Learners will see your changes when you save.',
  viewCourses: 'View courses',
  restored: 'Your unfinished course is back as you left it.',
  pictureLost: 'The picture you uploaded could not be kept. Upload it again under Details.',
  startAgain: 'Start again',
  openCourses: 'Open your courses in a new tab',
  needsContent: 'Add a lesson before you publish. You can save the course as a draft now.',
  needsLength:
    'Give each video its length before you publish. You can save the course as a draft now.',
} as const;

/** The ways to start a course that has nothing in it. */
export const FIRST_COPY = {
  title: 'What comes first?',
  lead: 'Paste a link to something you already have.',
  video: { title: 'Video', about: 'Something to watch' },
  coach: { title: 'Coach', about: 'Someone to ask' },
  roleplay: { title: 'Roleplay', about: 'A safe place to try' },
  page: { title: 'Web page', about: 'Something to read' },
  write: 'Write a page',
  library: 'Pick from library',
} as const;

type NotSaved = Extract<SaveProblem, { kind: 'refused' }>;

const isLost = ({ problem }: NotSaved): boolean =>
  problem.kind === 'unreachable' || problem.kind === 'failed';

/** What to do about the one lesson that is in the way. */
const LESSON_IN_THE_WAY = {
  not_in_library: (title: string | null) =>
    `${notInLibrary(title)} Go back, take it out, then try again.`,
  file_gone: (title: string | null) =>
    `${fileGone(title)} Go back, replace the file, then try again.`,
  page_changed: pageChanged,
  tool_refused: (title: string | null) =>
    `${toolRefused(title)} Go back, change the lesson, then try again.`,
  tools_off: (title: string | null) => `${toolsOff(title)} Go back, take it out, then try again.`,
} as const;

/** Why what is in the course was not saved, when the course itself is there already. */
function contentFailed(failed: NotSaved): string {
  const { problem } = failed;
  if ('title' in problem) {
    return `The course is saved as a draft, but not what is in it. ${LESSON_IN_THE_WAY[problem.kind](problem.title)}`;
  }
  switch (problem.kind) {
    case 'signed_out':
      return 'The course is saved as a draft, but not what is in it: your session has ended. Sign in again in another tab, then try again here.';
    case 'forbidden':
      return 'The course is saved as a draft, but not what is in it: you can no longer change courses. Your roles may have changed.';
    case 'published_meanwhile':
      return 'Someone else published this course in the meantime, so what is in it is not saved yet. What you changed is still here. Save again, and learners get it at once.';
    case 'no_picture':
      return `The course is saved as a draft, but not its picture. ${problem.why ?? 'Try again, or choose another picture under Details.'}`;
    default:
      return isLost(failed)
        ? 'The course is saved as a draft, but maybe not what is in it. Try again: it goes on with the same course, and adds nothing twice.'
        : 'The course is saved as a draft, but what is in it was refused. Check the modules and lessons, then try again.';
  }
}

/** The files that were uploaded went with the draft. */
const stillHere = ({ lost = [] }: NotSaved): string =>
  lost.length === 0
    ? 'What you typed is still here.'
    : `What you typed is still here. Upload again: ${lost.map(quoted).join(', ')}.`;

/** Why the course was not saved. Nothing here asks for a reload: that would lose what was typed. */
export function saveFailed(failed: NotSaved): string {
  if (failed.problem.kind === 'choice_expired') {
    return CHOICE_EXPIRED;
  }
  if (failed.made) {
    return contentFailed(failed);
  }
  switch (failed.problem.kind) {
    case 'signed_out':
      return 'Your session has ended. Sign in again in another tab, then try again here. What you typed is still here.';
    case 'forbidden':
      return 'You can no longer add courses. Your roles may have changed.';
    case 'conflict':
      return 'This course could not be added as it is. Check the details and the content, then try again.';
    case 'gone':
      return `Someone deleted the draft of this course. Save again to make a new one. ${stillHere(failed)}`;
    default:
      return 'Something went wrong, and the course may already be in your list as a draft. Try again: if it is there, saving goes on with that one.';
  }
}

/** Whether the course may be there although no good answer came. */
export const maybeSaved = (failed: NotSaved): boolean => !failed.made && isLost(failed);
