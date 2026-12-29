import { ApiError } from '../errors.js';

/** Refuses a change made from older values. Names the fields, not what is in them now. */
export const changedMeanwhile = (what: string, fields: readonly string[]): ApiError =>
  new ApiError(
    'conflict',
    `Someone else changed ${what}, so nothing was saved`,
    fields.map((path) => ({ path, message: 'Someone else changed this' })),
  );
