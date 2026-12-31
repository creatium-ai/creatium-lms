'use client';

import { useRef } from 'react';
import { runPackage, type PackageDone, type PackageUse } from './run';
import { sendPackage, type PackageTarget } from './send';
import { useUpload, type Upload } from './useUpload';

export type PackageUpload = Upload<PackageDone>;

/** The upload of a package to one place. */
export function usePackageUpload(use: PackageUse): PackageUpload {
  const selection = useRef<{ target?: PackageTarget }>({});
  const upload = useUpload<PackageDone>((run) => {
    const chosen = selection.current;
    const target = async () => {
      if (use.into !== 'module') {
        return use.target();
      }
      if (chosen.target) {
        return chosen.target;
      }
      const ready = await use.target();
      if (ready && !run.signal.aborted) {
        chosen.target = ready;
      }
      return ready;
    };
    return runPackage({ ...use, ...run, target, send: sendPackage });
  });
  return {
    ...upload,
    choose: (file) => {
      selection.current = {};
      upload.choose(file);
    },
  };
}
