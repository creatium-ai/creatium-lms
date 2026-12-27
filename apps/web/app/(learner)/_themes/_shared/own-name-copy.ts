import { NO_INVISIBLE_CHARACTERS, PEOPLE_LIMITS } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../_ui/lost-answer';
import { isTransient, type ClientFailure } from '../../_client/learner-api';
import { mayBeSaved } from '../../_client/may-be-saved';

export const NAME_COPY = {
  change: (name: string) => `${name}, change your name`,
  edit: 'Edit your name',
  label: 'Your name',
  save: 'Save',
  saving: 'Saving',
  cancel: 'Cancel',
  invalid: `Enter a name of up to ${PEOPLE_LIMITS.displayName} characters.`,
  hidden: 'This name has hidden characters in it. Type it instead of pasting it.',
  saved: (name: string) => `Your name is now ${name}.`,
  maybe: (name: string) => `No answer came, so your name may be ${name} by now.`,
} as const;

const WHY: Readonly<Record<string, string>> = {
  validation_failed: NAME_COPY.invalid,
  unauthenticated: 'You are signed out, so your name was not saved. Sign in again to change it.',
  conflict:
    'Your name comes from your organization’s directory. Ask an administrator to change it there.',
};
const TRY_AGAIN = 'Your name was not saved. Check your connection and try again.';
const NOT_SAVED = 'Your name was not saved. Ask an administrator for help.';

/** Why a name cannot be sent as it is. */
export const whyInvalid = (name: string): string =>
  NO_INVISIBLE_CHARACTERS.test(name) ? NAME_COPY.invalid : NAME_COPY.hidden;

/** Why a name was not saved, in words for the person. */
export function whyNotSaved(failure: ClientFailure): string {
  if (Object.hasOwn(WHY, failure.code)) {
    return WHY[failure.code] ?? NOT_SAVED;
  }
  if (mayBeSaved(failure)) {
    return UNSURE_MESSAGE;
  }
  return isTransient(failure) ? TRY_AGAIN : NOT_SAVED;
}
