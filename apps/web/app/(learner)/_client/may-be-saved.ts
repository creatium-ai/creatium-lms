import type { ClientFailure } from './learner-api';

/** No answer reached the page, or its server, or it cannot be read. */
const NO_CLEAR_ANSWER: ReadonlySet<string> = new Set(['offline', 'unreachable', 'unexpected']);

/** Whether a change that failed may have been made all the same. */
export const mayBeSaved = ({ code }: Pick<ClientFailure, 'code'>): boolean =>
  NO_CLEAR_ANSWER.has(code);
