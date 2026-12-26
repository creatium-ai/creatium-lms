import type { Failure } from '../_actions/outcome';

/** One item is in the way of the whole save, so its name is what helps. */
export const notInLibrary = (title: string | null): string =>
  `${title ? `“${title}”` : 'A lesson you added'} is no longer in the library.`;

/** An uploaded file is kept for a day until something that has it is saved. */
export const fileGone = (title: string | null): string =>
  `The file of ${title ? `“${title}”` : 'this lesson'} is no longer there. Upload it again.`;

const noPicture = (why = 'Save again to try it once more, or choose another one.'): string =>
  `Your other changes are saved, but not the picture. ${why}`;

const categoryMoved = (category: string): string =>
  `This course ${category ? `is in “${category}”` : 'has no category'} now, so nothing was saved yet. If that is wrong, choose its category again. Then save.`;

const ourSide = (requestId: string | null): string =>
  `Something went wrong on our side. Try again.${requestId ? ` Reference ${requestId}.` : ''}`;

/** Why an action did not happen, as one plain sentence. `conflict` is worded per action. */
export function failureText(failure: Failure, conflict: string): string {
  switch (failure.kind) {
    case 'signed_out':
      return 'Your session has ended. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer do this. Your roles may have changed. Reload to see what you can do.';
    case 'gone':
      return 'This course no longer exists. It may have been deleted.';
    case 'conflict':
      return conflict;
    case 'not_in_library':
      return `${notInLibrary(failure.title)} Take it out of the course, then try again.`;
    case 'file_gone':
      return fileGone(failure.title);
    case 'no_picture':
      return noPicture(failure.why);
    case 'category_moved':
      return categoryMoved(failure.category);
    case 'unreachable':
      return 'The LMS could not be reached, so this may not have been saved. Check, then try again.';
    default:
      return ourSide(failure.requestId);
  }
}

export const CONFLICTS = {
  publish:
    'This course cannot be published yet. It needs something that can be opened, and a video needs its length.',
  change:
    'This change was refused. The type cannot change once people have started the course, and a published video needs its length. Reload to see the course as it is now.',
} as const;
