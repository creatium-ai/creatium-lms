import { SAVED_REPORT_LIMITS } from '@open-lms/contracts';
import { CHANGE_REASONS, type ChangeReason } from '../../settings/sign-in/_copy/reasons';
import { FULL } from './_copy';

const OWN = {
  full: FULL,
  full_shared: `Your company can share up to ${SAVED_REPORT_LIMITS.shared} reports. Save this one without sharing it.`,
  full_emails: `You can get up to ${SAVED_REPORT_LIMITS.emails} reports by email. Stop one to get another.`,
  no_such_choice: 'That team, group or course is gone, or you cannot see it. Choose another.',
  moved:
    'This report was changed in another window, so nothing was saved. Copy what you typed, then reload the page.',
  made_otherwise:
    'Your first try had saved this report already. Open it from the list to change it.',
  gone: 'This report is no longer there.',
  not_allowed: 'You are not allowed to do this.',
  busy: 'Someone else is changing reports right now. Try again.',
} as const;
export type ReportReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<ReportReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, in plain words, with the reference support can look up. */
export const reportReason = (reason: ReportReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
