import { CHANGE_REASONS, type ChangeReason } from '../sign-in/_copy/reasons';
import { FULL } from './_copy';

const OWN = {
  full: FULL,
  moved:
    'Someone else changed this badge meanwhile, so nothing was saved. Copy what you typed, then reload the page.',
  made_otherwise:
    'Your first try had saved this badge already. Open it from the list to change it.',
  no_goal: 'That course or learning path is no longer there. Choose another.',
  given: 'Someone was given this badge, so it stays. You can turn it off.',
  inactive: 'This badge was turned off. Turn it on to give it.',
  gone: 'This badge or person is no longer there.',
  not_allowed: 'You are not allowed to change the badges.',
  busy: 'Someone else is changing the badges right now. Try again.',
} as const;
export type BadgeReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<BadgeReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why a change was refused, with the API's own words for a limit. */
export const refusalText = (refused: {
  reason: BadgeReason;
  requestId: string | null;
  message?: string;
}): string => refused.message ?? badgeReason(refused.reason, refused.requestId);

/** Why something did not happen, in plain words, with the reference support can look up. */
export const badgeReason = (reason: BadgeReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
