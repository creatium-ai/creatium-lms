'use client';

import { runPackage, type PackageDone, type PackageUse } from './run';
import { sendPackage } from './send';
import { useUpload, type Upload } from './useUpload';

export type PackageUpload = Upload<PackageDone>;

/** The upload of a package to one place. */
export const usePackageUpload = (use: PackageUse): PackageUpload =>
  useUpload((run) => runPackage({ ...use, ...run, send: sendPackage }));
