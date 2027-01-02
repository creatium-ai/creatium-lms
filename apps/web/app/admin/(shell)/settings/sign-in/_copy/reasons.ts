import { MAYBE_YOURS } from '../../../../../_ui/lost-answer';

/** It may have been this person, in another tab or in a request whose answer was lost. */
export const movedText = (group: string): string =>
  `What ${group} gives was changed after you opened it, so nothing was saved. The list shows the role it gives now.`;

/** Why a change to the sign-in settings did not happen, in plain words. */
export const CHANGE_REASONS = {
  duplicate: 'This group already gives that role. Choose another role, or another group.',
  /** The same, when it may be from a try here that got no answer. */
  maybe_yours: MAYBE_YOURS,
  change_refused:
    'The role was not changed. This group may already give that role, or the change would leave your organization with no admin.',
  last_admin: 'This mapping gives your organization its only admin, so it cannot be removed.',
  not_allowed:
    'You are not allowed to make this change. A change that takes away your own access to roles is refused too.',
  moved: movedText('this group'),
  joining_changed: 'Someone else changed this, so nothing was saved. This is how it is now.',
  joining_blocked: 'This cannot be turned on here right now.',
  no_places: 'Your plan has no place left for another person.',
  gone: 'This no longer exists. Someone else may have removed it.',
  unreachable:
    'We could not reach the server, so we do not know whether this was saved. Reload the page to check.',
  signed_out: 'You were signed out. Sign in again, then try once more.',
  failed: 'Something went wrong. Try again. If it keeps happening, tell support.',
} as const;
export type ChangeReason = keyof typeof CHANGE_REASONS;

/** `Reference` lets support find what happened; only an error has one. */
export const reasonText = (reason: ChangeReason, requestId: string | null = null): string =>
  requestId === null ? CHANGE_REASONS[reason] : `${CHANGE_REASONS[reason]} Reference: ${requestId}`;
