import { ApiError } from '../errors.js';

/** The file is not one an import takes. `path` is where in it, and `message` what is wrong there. */
export const refusedFile = (message: string, path = 'file'): ApiError =>
  new ApiError('package_refused', message, [{ path, message }]);
