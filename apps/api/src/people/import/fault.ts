import { type ImportFileProblem } from '@open-lms/contracts';
import { ApiError } from '../../errors.js';

/** The file cannot be read at all, for something on this line if it is given. Never quotes it. */
export const fileFault = (path: ImportFileProblem, message: string, line?: number): ApiError =>
  new ApiError('validation_failed', 'The file cannot be read', [
    { path, message, ...(line && { line }) },
  ]);
