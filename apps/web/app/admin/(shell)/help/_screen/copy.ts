import type { AskFailure, AskField } from './ask';

export const TITLE = 'Get help';
export const ASK = 'Ask a question';
export const PAID = 'Paid support';

export const FIELD_ERRORS: Readonly<Record<AskField, string>> = {
  subject: 'Add a subject.',
  message: 'Add a message.',
};

export const FAILURES: Readonly<Record<Exclude<AskFailure['kind'], 'invalid'>, string>> = {
  refused: 'You were signed out, or may no longer ask for help here.',
  too_many: 'You have sent a lot of questions. Wait a little and try again.',
  no_mail: 'Email was turned off here. Reload to see where to write.',
  failed: 'That did not work. Try again.',
};
