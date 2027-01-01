import type { Database } from '@open-lms/db';
import type { Api } from '../http/route.js';
import type { ObjectStore } from '../storage/object-store.js';
import { registerLibraryPackageAttach } from './library-package-attach.js';
import { registerLibraryPackageUploadRoute } from './library-package-upload.js';

type Env = Readonly<Record<string, string | undefined>>;

/** Off unless `LIBRARY_PACKAGES` is exactly `true`: the admin pages cannot use it yet. */
export const libraryPackagesOn = (env: Env): boolean => env.LIBRARY_PACKAGES === 'true';

/** Keeps a SCORM or cmi5 package in the library once, for lessons of many courses. */
export function registerLibraryPackages(
  api: Api,
  db: () => Database,
  store: ObjectStore | undefined,
): void {
  registerLibraryPackageUploadRoute(api, db, store);
  registerLibraryPackageAttach(api, db, store);
}
