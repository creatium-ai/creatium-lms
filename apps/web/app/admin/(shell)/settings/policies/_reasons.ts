import { CHANGE_REASONS, type ChangeReason } from '../sign-in/_copy/reasons';
import { FULL } from './_copy';

const OWN = {
  full: FULL,
  moved:
    'Someone else changed this policy meanwhile, so nothing was saved. Copy what you typed, then reload the page.',
  /** The same, after a try here that got no answer. */
  maybe_saved:
    'This policy was changed after you opened it, maybe by your last try, so nothing was saved now. Save again. If that fails too, copy what you typed, then reload the page.',
  stopped: 'This policy is no longer used, so it cannot be changed.',
  made_otherwise:
    'Your first try had saved this policy already. Open it from the list to change it.',
  published: 'This policy was published meanwhile, so it stays.',
  gone: 'This policy is no longer there.',
  not_allowed: 'You are not allowed to change the policies.',
  busy: 'Someone else is changing the policies right now. Try again.',
} as const;
export type PolicyReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<PolicyReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, in plain words, with the reference support can look up. */
export const policyReason = (reason: PolicyReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
