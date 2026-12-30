import { type ErrorDetail, type ImportFileProblem } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';

/** The file cannot be read at all, for something at this place if it is given. Never quotes it. */
export const fileFault = (
  path: ImportFileProblem,
  message: string,
  at: Pick<ErrorDetail, 'line' | 'column'> = {},
): ApiError =>
  new ApiError('validation_failed', 'The file cannot be read', [{ path, message, ...at }]);
