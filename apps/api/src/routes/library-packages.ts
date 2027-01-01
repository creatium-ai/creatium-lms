import type { Database } from '@open-lms/db';
import type { Api } from '../http/route.js';
import type { ScormContent } from '../scorm/launch.js';
import { registerLibraryPackageAttach } from './library-package-attach.js';
import { registerLibraryPackageUploadRoute } from './library-package-upload.js';

type Env = Readonly<Record<string, string | undefined>>;

/** Off unless `LIBRARY_PACKAGES` is exactly `true`: the admin pages cannot use it yet. */
export const libraryPackagesOn = (env: Env): boolean => env.LIBRARY_PACKAGES === 'true';

/** Keeps a SCORM or cmi5 package in the library once, for lessons of many courses. */
export function registerLibraryPackages(
  api: Api,
  db: () => Database,
  scorm: ScormContent | undefined,
): void {
  registerLibraryPackageUploadRoute(api, db, scorm?.store, scorm?.playsH5p);
  registerLibraryPackageAttach(api, db, scorm?.store);
}
