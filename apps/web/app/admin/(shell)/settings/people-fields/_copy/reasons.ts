import { CHANGE_REASONS, type ChangeReason } from '../../sign-in/_copy/reasons';
import { WRONG } from './form';

const OWN = {
  name_taken: WRONG.taken,
  name_reserved: WRONG.reserved,
  full: 'You can have up to 20 fields. Someone else may have added one meanwhile.',
  made_and_gone:
    'Someone deleted this field meanwhile. Nothing was created. Add it again if you still want it.',
  made_otherwise:
    'Your first try had made this field already. What you changed after that was not saved. You can change the field in the list.',
  moved: 'Someone else changed your fields meanwhile, so nothing was saved.',
  gone: 'Someone deleted this field meanwhile.',
  not_allowed: 'You are not allowed to change the fields.',
  unreachable:
    'We did not get a clear answer from the server, so this may have been saved. Try again: nothing is saved twice.',
} as const;
export type FieldReason = ChangeReason | keyof typeof OWN;

const REASONS: Readonly<Record<FieldReason, string>> = { ...CHANGE_REASONS, ...OWN };

/** Why something did not happen, in plain words, with the reference support can look up. */
export const reasonText = (reason: FieldReason, requestId: string | null): string =>
  requestId === null ? REASONS[reason] : `${REASONS[reason]} Reference: ${requestId}`;
