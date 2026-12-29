import { CHANGED_MESSAGE, UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { SaveProblem } from '../../../setup/actions';

export const COPY = {
  name: 'Company name',
  example: 'Example School',
  hint: 'People see it in emails and on the sign-in page.',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',
} as const;

export const PROBLEMS: Readonly<Record<SaveProblem, string>> = {
  name: 'Enter a name on one line, up to 80 characters.',
  conflict: 'Someone else changed this. Reload the page and try again.',
  company_changed: CHANGED_MESSAGE,
  refused: 'Your account may not change this. Ask an administrator.',
  unreachable: UNSURE_MESSAGE,
  failed: 'It could not be saved. Try again in a moment.',
};
