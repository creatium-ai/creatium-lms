import { CHANGE_REASONS, type ChangeReason } from '../../sign-in/_copy/reasons';

const OWN = {
  moved: 'This tool changed and was not removed. Review it before choosing Remove again.',
  in_use: 'This tool was not removed, because a course or the library opens it. Change that first.',
  too_many: 'That is a lot of tests in a short time. Wait a minute, then try again.',
  not_allowed: 'You are not allowed to change outside tools.',
} as const;
export type ToolReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<ToolReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, in plain words, with the reference support can look up. */
export const reasonText = (reason: ToolReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
