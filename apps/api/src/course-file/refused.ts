import { ApiError } from '../errors.js';
import { type PackageProblemCode, PackageRefused } from '../scorm/package/problems.js';
import { type ZipListing } from '../scorm/package/zip.js';

/** The file is not one an import takes. `path` is where in it, and `message` what is wrong there. */
export const refusedFile = (message: string, path = 'file'): ApiError =>
  new ApiError('package_refused', message, [{ path, message }]);

/** The zip itself is refused: a file in it, or all of it. */
export const refusedZip = ({ code, problems }: PackageRefused): ApiError =>
  new ApiError(
    code === 'too_large' ? 'payload_too_large' : 'package_refused',
    problems[0].message,
    problems.map(({ path = 'file', message }) => ({ path, message })),
  );

/** One package in the file is refused. `problem` is the rule it breaks, which the log can say. */
export class InnerPackageRefused extends ApiError {
  readonly problem: PackageProblemCode;

  constructor(
    { problems, code }: PackageRefused,
    { title, folder, listing }: { title: string; folder: string; listing: ZipListing },
  ) {
    const isFile = (path?: string) => listing.files.some(({ name }) => name === path);
    super(
      'package_refused',
      `The package of "${title}" was refused: ${problems[0].message}`,
      problems.map(({ path, message }) => ({
        path: isFile(path) ? `${folder}/${path}` : folder,
        message,
      })),
    );
    this.problem = code;
  }
}

/** Does something with a package of the file, and says which one it is when that is refused. */
export async function withPackage<T>(
  one: { title: string; folder: string; listing: ZipListing },
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (err) {
    throw err instanceof PackageRefused ? new InnerPackageRefused(err, one) : err;
  }
}
