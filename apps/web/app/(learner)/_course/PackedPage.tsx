'use client';

import { hasPackage, type PageDoc } from '@open-lms/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { isTransient } from '../_client/learner-api';
import { useCalls } from './calls';
import { PackagePlayer } from './PackagePlayer';
import { NotOpen, Written } from './PagePlayer';
import type { PlayerProps } from './players';
import type { LivePlayable } from './use-course';

/** The words. Reading them starts nothing: a package starts only where the learner presses it. */
function useWordsAround({ at, fail }: LivePlayable) {
  const { readItemPage } = useCalls();
  const [doc, setDoc] = useState<PageDoc | null>(null);
  const [failed, setFailed] = useState(false);
  const again = useCallback(async () => {
    setFailed(false);
    const result = await readItemPage(at);
    if (result.ok) {
      setDoc(result.data.page);
    } else if (isTransient(result.failure)) {
      setFailed(true);
    } else {
      fail(result.failure);
    }
  }, [readItemPage, at, fail]);
  useEffect(() => void again(), [again]);
  return { doc, failed, again: () => void again() };
}

/** Always with its package: where the page does not say its place, it comes after the words. */
const withPlace = (doc: PageDoc): PageDoc =>
  hasPackage(doc) ? doc : { ...doc, content: [...doc.content, { type: 'package' }] };

/** A lesson with words around a package. It is done when the package says so. */
export function PackedPage(props: PlayerProps): JSX.Element {
  const { live } = props;
  const { doc, failed, again } = useWordsAround(live);
  return doc === null ? (
    <NotOpen failed={failed} again={again} />
  ) : (
    <Written live={live} doc={withPlace(doc)} packaged={<PackagePlayer {...props} />} />
  );
}
