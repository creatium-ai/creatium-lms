'use client';

import { useOneUpload, type OneUpload } from '../_upload/useOneUpload';
import { PACKAGE_COPY } from './package-copy';
import { runPackage, type PackageState, type PackageUse } from './run';
import { sendPackage } from './send';

const START: PackageState = { stage: { kind: 'choosing' }, refused: null };

export type PackageUpload = PackageState & OneUpload;

/** The upload of a package, looked into before it is sent. */
export function usePackageUpload(use: PackageUse): PackageUpload {
  const { state, ...upload } = useOneUpload<PackageState>({
    start: START,
    run: (run) => runPackage({ ...use, ...run, send: sendPackage }),
    words: PACKAGE_COPY,
  });
  return { ...state, ...upload };
}
