import { ConnectorError } from '@open-lms/connectors';
import { type CloudFileProblem } from '@open-lms/contracts';
import { ApiError } from '../errors.js';

const WORDS: Readonly<Record<CloudFileProblem, string>> = {
  sign_in_over: 'This sign-in is no longer valid. Sign in again',
  access_not_given: 'The LMS was not allowed to read the file. Sign in again and allow it',
  app_not_working: 'The app of your organization does not work there. Tell your admin',
  file_not_there: 'This file cannot be read. Choose another one',
};
export const no = (path: CloudFileProblem): ApiError =>
  new ApiError('conflict', WORDS[path], [{ path, message: WORDS[path] }]);

/** A provider's refusal in our own words. Its own could hold what is in a file. */
export async function asked<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (!(err instanceof ConnectorError)) {
      throw err;
    }
    const answers = {
      key_refused: () => no('sign_in_over'),
      missing_access: () => no('access_not_given'),
      app_refused: () => no('app_not_working'),
      unavailable: () =>
        new ApiError('provider_unavailable', 'The provider did not answer. Try again later'),
    };
    throw answers[err.reason]();
  }
}
