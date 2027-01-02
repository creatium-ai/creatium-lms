import { CHOICE_EXPIRED } from '@open-lms/contracts';
import { OFF } from '../../settings/outside-tools/_copy/screen';
import type { Failure } from '../_actions/outcome';

/** One item is in the way of the whole save, so its name is what helps. */
export const notInLibrary = (title: string | null): string =>
  `${title ? `“${title}”` : 'A lesson you added'} is no longer in the library.`;

/** An uploaded file is kept for a day until something that has it is saved. */
export const fileGone = (title: string | null): string =>
  `The file of ${title ? `“${title}”` : 'this lesson'} is no longer there. Upload it again.`;

/** The file was meant for the page as it was then. */
export const pageChanged = (title: string | null): string =>
  `The page ${title ? `“${title}”` : 'of a lesson'} was changed since you uploaded the file that replaces it. Look at the page. If the file should still take its place, upload it again.`;

/** The same for a lesson in an outside tool. */
export const toolRefused = (title: string | null): string =>
  `The outside tool of ${title ? `“${title}”` : 'a lesson'} cannot be opened. It may have been removed, or its link does not start with https://.`;

/** The same while this server opens no tools at all. */
export const toolsOff = (title: string | null): string =>
  `${title ? `“${title}”` : 'A lesson you added'} opens an outside tool, and those are switched off on this server.`;

export const withReference = (message: string, requestId: string | null): string =>
  requestId ? `${message} Reference ${requestId}.` : message;

const noPicture = (why = 'Save again to try it once more, or choose another one.'): string =>
  `Your other changes are saved, but not the picture. ${why}`;

const categoryMoved = (category: string): string =>
  `This course ${category ? `is in “${category}”` : 'has no category'} now, so nothing was saved yet. If that is wrong, choose its category again. Then save.`;

const LESSON_IN_THE_WAY = {
  not_in_library: (title: string | null) =>
    `${notInLibrary(title)} Take it out of the course, then try again.`,
  file_gone: fileGone,
  page_changed: pageChanged,
  tool_refused: (title: string | null) =>
    `${toolRefused(title)} Change the lesson, then try again.`,
  tools_off: () => `${OFF.title}. ${OFF.body}`,
} as const;

export const CHANGED_MEANWHILE =
  'Someone else changed this course meanwhile, so nothing was saved.';

export const LOOK_AGAIN = 'Someone changed the lessons. Look again, then publish.';

export const SKILL_REMOVED = 'A skill was removed. Check the skills and save again.';

export const GROUP_SET_REMOVED =
  'A set of groups was deleted. Choose the groups of the lesson again, then save.';

/** Nobody publishes what they could not look at. */
export const UNREAD =
  'What is in this course could not be loaded, so it cannot be published right now. Nothing is lost.';

export const PUBLISHED_MEANWHILE =
  'Someone else published this course in the meantime, so nothing is saved yet. What you changed is still here.';

/** The reasons that need nothing more to be told. */
export const REQUIRED_LESSON = 'Keep at least one required lesson in the course.';
export const NOTHING_SHOWN = 'Learners cannot see any lesson of this course. Show at least one.';

export const WAITS_IN_CIRCLE =
  'Some lessons or modules wait for each other, so nobody could open them. Change what one of them opens after, then save again.';

export const PEOPLE_GONE =
  'A lesson or module opens for a group or field that was removed, or that you cannot see. Choose another one, then save again.';

export const POLL_ANSWERED =
  'People have just answered a poll in this course, so its answers and the choice about names stay as they are. Put them back, then save again.';

export const REVIEWS_BEGUN =
  'Learners have just begun to review each other in this course, so who reviews an assignment and what it asks stay as they are. Put them back, then save again.';

const ALWAYS = {
  reviews_begun: REVIEWS_BEGUN,
  poll_answered: POLL_ANSWERED,
  nothing_shown: NOTHING_SHOWN,
  waits_in_circle: WAITS_IN_CIRCLE,
  people_gone: PEOPLE_GONE,
  required_lesson: REQUIRED_LESSON,
  choice_expired: CHOICE_EXPIRED,
  signed_out: 'Your session has ended. Reload the page to sign in again.',
  forbidden:
    'You can no longer do this. Your roles may have changed. Reload to see what you can do.',
  gone: 'This course no longer exists. It may have been deleted.',
  no_such_skill: SKILL_REMOVED,
  no_such_group_set: GROUP_SET_REMOVED,
  changed_meanwhile: CHANGED_MEANWHILE,
  published_meanwhile: PUBLISHED_MEANWHILE,
  unreachable:
    'The LMS could not be reached, so this may not have been saved. Check, then try again.',
} as const;

/** Why an action did not happen, as one plain sentence. `conflict` is worded per action. */
export function failureText(failure: Failure, conflict: string): string {
  if ('title' in failure) {
    return LESSON_IN_THE_WAY[failure.kind](failure.title);
  }
  switch (failure.kind) {
    case 'conflict':
      return conflict;
    case 'no_picture':
      return noPicture(failure.why);
    case 'category_moved':
      return categoryMoved(failure.category);
    case 'unreachable':
      return failure.requestId === undefined
        ? ALWAYS.unreachable
        : withReference(
            'The reply could not be read. Check whether the change was saved before trying again.',
            failure.requestId,
          );
    case 'failed':
      return withReference('Something went wrong on our side. Try again.', failure.requestId);
    default:
      return ALWAYS[failure.kind];
  }
}

export const CONFLICTS = {
  publish:
    'This course cannot be published yet. It needs something that can be opened, a video needs its length, and no lesson can use an outside tool that was removed.',
  change:
    'This change was refused. The type cannot change once people have started the course, and a published video needs its length. Reload to see the course as it is now.',
} as const;
