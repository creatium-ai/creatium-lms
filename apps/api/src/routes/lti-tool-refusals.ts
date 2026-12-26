import { type LtiToolChange } from '@open-lms/db';
import { ApiError } from '../errors.js';

export const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
export const noSuchTool = () => new ApiError('not_found', 'There is no such LTI tool');

/** Names the fields, not what is in them now. */
const changedMeanwhile = (fields: readonly string[]) =>
  new ApiError(
    'conflict',
    'Someone else changed this tool, so nothing was saved',
    fields.map((path) => ({ path, message: 'Someone else changed this' })),
  );

export function whyNotChanged(result: Exclude<LtiToolChange, { status: 'changed' }>): ApiError {
  if (result.status === 'changed_meanwhile') {
    return changedMeanwhile(result.fields);
  }
  return result.status === 'not_found' ? noSuchTool() : forbidden();
}
