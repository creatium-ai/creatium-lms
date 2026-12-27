'use client';

import { useRef, useState } from 'react';
import type { Found } from './found';
import type { PackageUse } from './run';
import { usePackageUpload, type PackageUpload } from './usePackageUpload';

/** Someone else changed what the upload was to replace, so it was not added. */
export interface Replaced {
  fileName: string;
  found: Found;
  lookAgain: () => void;
  /** Sends the same file, now that they know what it replaces. */
  replace: () => void;
}

export interface Replacing extends PackageUpload {
  /** Told in place of `refused`. */
  replaced: Replaced | null;
}

interface Place {
  /** The package that is shown there, null for none. Undefined: not known, so nothing is compared. */
  shown?: string | null;
  look: () => Promise<Found>;
}

/**
 * Uploads a package in the place of another. It says which one was shown when this began, however
 * the page changes since, so nobody replaces one they never saw.
 */
export function useReplacing(use: PackageUse, { shown, look }: Place): Replacing {
  const seen = useRef(shown);
  const looks = useRef(0);
  const [found, setFound] = useState<Found | null>(null);
  const upload = usePackageUpload({
    ...use,
    target: async () => {
      const target = await use.target();
      return target && { ...target, seen: seen.current };
    },
    onReplaced: () => setFound({ kind: 'changed' }),
  });

  /** What was found belongs to the file before, and so does a look that is still on its way. */
  const anew = () => {
    looks.current += 1;
    setFound(null);
  };
  const choose = (file: File) => {
    anew();
    upload.choose(file);
  };
  const retry = () => {
    anew();
    upload.retry();
  };
  const lookAgain = async () => {
    looks.current += 1;
    const mine = looks.current;
    setFound({ kind: 'looking' });
    const now = await look();
    if (mine !== looks.current) {
      return;
    }
    if (now.kind === 'now') {
      seen.current = now.package?.id ?? null;
    }
    setFound(now);
  };

  const { refused } = upload;
  const replaced =
    refused && found
      ? { fileName: refused.fileName, found, lookAgain: () => void lookAgain(), replace: retry }
      : null;
  return { ...upload, choose, retry, refused: replaced ? null : refused, replaced };
}
