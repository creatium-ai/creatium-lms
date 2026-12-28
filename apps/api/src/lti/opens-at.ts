import { ApiError } from '../errors.js';
import { type LtiContext } from './context.js';

/** Whether this install is not set up for LTI: then it opens no tool, at whatever address. */
export function toolsAreOff(lti: () => LtiContext): boolean {
  try {
    lti();
    return false;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'lti_unavailable') {
      return true;
    }
    throw error;
  }
}

/** A launch hands over a signed token, so it goes to https, unless the install allows http. */
export const mayOpenAt =
  (lti: () => LtiContext) =>
  (url: string): boolean =>
    !toolsAreOff(lti) && (new URL(url).protocol !== 'http:' || lti().settings.allowHttpTools);
