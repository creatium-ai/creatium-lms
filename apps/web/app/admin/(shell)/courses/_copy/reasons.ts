import type { Failure } from '../_actions/outcome';

/** One item is in the way of the whole save, so its name is what helps. */
export const notInLibrary = (title: string | null): string =>
  `${title ? `“${title}”` : 'A lesson you added'} is no longer in the library.`;

/** An uploaded file is kept for a day until something that has it is saved. */
export const fileGone = (title: string | null): string =>
  `The file of ${title ? `“${title}”` : 'this lesson'} is no longer there. Upload it again.`;

/** The same for a lesson in an outside tool. */
export const toolRefused = (title: string | null): string =>
  `The outside tool of ${title ? `“${title}”` : 'a lesson'} cannot be opened. It may have been removed, or its link does not start with https://.`;

const onOurSide = (requestId: string | null): string =>
  requestId
    ? `Something went wrong on our side. Try again. Reference ${requestId}.`
    : 'Something went wrong on our side. Try again.';

const noPicture = (why = 'Save again to try it once more, or choose another one.'): string =>
  `Your other changes are saved, but not the picture. ${why}`;

const categoryMoved = (category: string): string =>
  `This course ${category ? `is in “${category}”` : 'has no category'} now, so nothing was saved yet. If that is wrong, choose its category again. Then save.`;

const LESSON_IN_THE_WAY = {
  not_in_library: (title: string | null) =>
    `${notInLibrary(title)} Take it out of the course, then try again.`,
  file_gone: fileGone,
  tool_refused: (title: string | null) =>
    `${toolRefused(title)} Change the lesson, then try again.`,
} as const;

export const CHANGED_MEANWHILE =
  'Someone else changed this course meanwhile, so nothing was saved.';

/** The reasons that need nothing more to be told. */
const ALWAYS = {
  signed_out: 'Your session has ended. Reload the page to sign in again.',
  forbidden:
    'You can no longer do this. Your roles may have changed. Reload to see what you can do.',
  gone: 'This course no longer exists. It may have been deleted.',
  changed_meanwhile: CHANGED_MEANWHILE,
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
    case 'failed':
      return onOurSide(failure.requestId);
    default:
      return ALWAYS[failure.kind];
  }
}

export const CONFLICTS = {
  publish:
    'This course cannot be published yet. It needs something that can be opened, and a video needs its length.',
  change:
    'This change was refused. The type cannot change once people have started the course, and a published video needs its length. Reload to see the course as it is now.',
} as const;
