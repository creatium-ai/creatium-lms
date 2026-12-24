// What a request says about a due date, and why it cannot be saved.
import type { DueDate } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

export const notValid = (path: string): Answer =>
  failure('validation_failed', [{ path, message: 'mock: bad due date' }]);

/** Why this due date cannot be saved, or null when it can. */
export function dueProblem(due: DueDate | undefined, relative: boolean): Answer | null {
  switch (due?.kind) {
    case 'none':
      return null;
    case 'fixed':
      return Date.parse(due.at) > Date.now() ? null : notValid('body.due.at');
    case 'relative':
      return relative && due.days >= 1 ? null : notValid('body.due');
    default:
      return notValid('body.due');
  }
}

export const ownDueOf = (due: DueDate): string | null => (due.kind === 'fixed' ? due.at : null);
