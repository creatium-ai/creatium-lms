import { CHOICE_EXPIRED } from '@open-lms/contracts';
import type { Failure } from '../_actions/outcome';
import {
  fileGone,
  GROUP_SET_REMOVED,
  notInLibrary,
  pageChanged,
  POLL_ANSWERED,
  REVIEWS_BEGUN,
  PUBLISHED_MEANWHILE,
  NOTHING_SHOWN,
  REQUIRED_LESSON,
  SKILL_REMOVED,
  toolRefused,
  toolsOff,
  WAITS_IN_CIRCLE,
  PEOPLE_GONE,
} from '../_copy/reasons';
import { quoted } from './editor-copy';
import type { Clashes } from './merge';

const NAMED = 3;

function namesOf(names: readonly string[]): string {
  const more = names.length - NAMED;
  const first = names.slice(0, NAMED).map(quoted).join(', ');
  return more > 0 ? `${first} and ${more} more` : first;
}

/** What both sides changed, by name where that is known. */
function aboutBoth({ shown, gone, unmoved }: Clashes): string {
  const lost =
    gone.length > 0 ? `They removed ${namesOf(gone)}, which you had changed or moved.` : '';
  const kept =
    shown.length > 0
      ? `They also changed, moved or removed ${namesOf(shown)}, and yours is shown.`
      : '';
  const dropped =
    unmoved.length > 0
      ? `You moved ${namesOf(unmoved)} to a module that is full or was removed, so that move was not kept.`
      : '';
  return (
    [lost, kept, dropped].filter(Boolean).join(' ') ||
    'Where you both changed the same thing, yours is shown.'
  );
}

/** Said wherever someone else's changes came in while a course was being changed. */
export const mergedText = (clashes: Clashes): string =>
  `Someone else changed this course in the meantime. Their changes are here now with yours, and yours are not saved yet. ${aboutBoth(clashes)} Look it over, then save again.`;

export const CONTENT_COPY = {
  title: 'Content',
  lead: 'In the order learners see it.',
  live: 'This course is published, so learners get what you change as soon as you save it.',
  publishedMeanwhile: PUBLISHED_MEANWHILE,
  restored: 'What you changed and did not save is back as you left it.',
  restoredSent:
    'What you changed is back as you left it. Your last save got no answer, so it may be saved already. Save again: nothing is added twice.',
  undo: 'Undo my changes',
  save: 'Save changes',
  cancel: 'Cancel',
  leaveTitle: 'Leave without saving?',
  leaveBody: 'What you changed here is not saved yet, and it will be lost.',
  leaveSavingTitle: 'Leave while it is being saved?',
  leaveSavingBody: 'If you leave now, you will not see whether your changes were saved.',
  leave: 'Leave',
  stay: 'Stay here',
  fixedTitle: 'This course stays in one part',
  fixedBody:
    'It was made before courses had modules, and people may be in the middle of it. Make a new course to use modules.',
  back: 'Back to the course',
} as const;

/** One lesson is in the way of the whole save. */
const LESSON_IN_THE_WAY = {
  not_in_library: (title: string | null) =>
    `${notInLibrary(title)} Nothing was saved. Take it out of the course, then save again.`,
  file_gone: (title: string | null) =>
    `${fileGone(title)} Nothing was saved. Replace the file, then save again.`,
  page_changed: (title: string | null) => `Nothing was saved. ${pageChanged(title)}`,
  tool_refused: (title: string | null) =>
    `${toolRefused(title)} Nothing was saved. Change the lesson, then save again.`,
  tools_off: (title: string | null) =>
    `${toolsOff(title)} Nothing was saved. Take it out, then save again.`,
} as const;

const conflictText = (isLive: boolean): string =>
  isLive
    ? 'This was refused. A published course needs something to open, and each video in it needs its length. Put that right, then save again.'
    : 'This was refused. Check the modules and lessons, then save again.';

const REASONS: Partial<Record<Failure['kind'], string>> = {
  signed_out:
    'Your session has ended. Sign in again in another tab, then save again here. What you changed is still here.',
  forbidden: 'You can no longer change this course. Your roles may have changed.',
  gone: 'This course is no longer there. Someone may have deleted it.',
  no_such_skill: SKILL_REMOVED,
  no_such_group_set: GROUP_SET_REMOVED,
  required_lesson: REQUIRED_LESSON,
  poll_answered: POLL_ANSWERED,
  reviews_begun: REVIEWS_BEGUN,
  nothing_shown: NOTHING_SHOWN,
  waits_in_circle: WAITS_IN_CIRCLE,
  people_gone: PEOPLE_GONE,
  published_meanwhile: PUBLISHED_MEANWHILE,
  unreachable:
    'No answer came back, so your changes may be saved or not. Save again: nothing is added twice.',
};

/** Why the modules were not saved. Nothing here asks for a reload: what was changed stays. */
export function contentFailure(failure: Failure, isLive: boolean): string {
  if ('title' in failure) {
    return LESSON_IN_THE_WAY[failure.kind](failure.title);
  }
  switch (failure.kind) {
    case 'conflict':
      return conflictText(isLive);
    case 'choice_expired':
      return CHOICE_EXPIRED;
    default:
      return (
        REASONS[failure.kind] ??
        'Something went wrong on our side, and your changes may not be saved. Save again: nothing is added twice.'
      );
  }
}
