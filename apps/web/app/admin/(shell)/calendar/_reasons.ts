import { CHANGE_REASONS, type ChangeReason } from '../settings/sign-in/_copy/reasons';
import { FULL } from './_copy';

const OWN = {
  full: FULL,
  moved:
    'Someone else changed this event meanwhile, so nothing was saved. Close it and open it again to see the change.',
  made_otherwise:
    'Your first try had added this event already. Open it from the list to change it.',
  no_audience: 'A group, team or course you chose is no longer there. Choose again.',
  gone: 'This event is no longer there.',
  not_allowed: 'You are not allowed to change this event.',
  busy: 'Someone else is changing the calendar right now. Try again.',
} as const;
export type EventReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<EventReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, in plain words, with the reference support can look up. */
export const eventReason = (reason: EventReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
