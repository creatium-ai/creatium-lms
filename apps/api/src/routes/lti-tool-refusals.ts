import { type LtiToolChange } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { changedMeanwhile } from '../http/changed-meanwhile.js';

export const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
export const noSuchTool = () => new ApiError('not_found', 'There is no such LTI tool');

export function whyNotChanged(result: Exclude<LtiToolChange, { status: 'changed' }>): ApiError {
  if (result.status === 'changed_meanwhile') {
    return changedMeanwhile('this tool', result.fields);
  }
  return result.status === 'not_found' ? noSuchTool() : forbidden();
}
