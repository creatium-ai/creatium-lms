'use client';

import { hasPackage, type PageDoc } from '@open-lms/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { isTransient } from '../_client/learner-api';
import { useCalls } from './calls';
import { PackagePlayer } from './PackagePlayer';
import { NotOpen } from './NotOpen';
import { Written } from './PagePlayer';
import type { PlayerProps } from './players';
import type { LivePlayable } from './use-course';

/** The words. Reading them starts nothing: a package starts only where the learner presses it. */
function useWordsAround({ at, fail, refresh }: LivePlayable, hasPage: boolean) {
  const { readItemPage } = useCalls();
  const [doc, setDoc] = useState<PageDoc | null>(null);
  const [failed, setFailed] = useState(false);
  const again = useCallback(async () => {
    setFailed(false);
    const result = await readItemPage(at);
    if (result.ok) {
      setDoc((current) => current ?? result.data.page);
    } else if (result.failure.code === 'not_found' && result.failure.status === 404) {
      // The page, course access, or lesson order may have changed since the outline was read.
      await refresh();
      setFailed(true);
    } else if (isTransient(result.failure)) {
      setFailed(true);
    } else {
      fail(result.failure);
    }
  }, [readItemPage, at, fail, refresh]);
  useEffect(() => {
    // A different package position would remount the live frame and discard its state.
    if (hasPage && doc === null) {
      void again();
    }
  }, [again, doc, hasPage]);
  return { doc, failed, again: () => void again() };
}

/** Always with its package: where the page does not say its place, it comes after the words. */
const withPlace = (doc: PageDoc): PageDoc =>
  hasPackage(doc) ? doc : { ...doc, content: [...doc.content, { type: 'package' }] };

/** A lesson with words around a package. It is done when the package says so. */
export function PackedPage(props: PlayerProps): JSX.Element {
  const { live, hasPage = true } = props;
  const [withoutWords, setWithoutWords] = useState(false);
  const { doc, failed, again } = useWordsAround(live, hasPage && !withoutWords);
  if (!withoutWords && !hasPage && doc === null) {
    setWithoutWords(true);
  }
  if (withoutWords) {
    return <PackagePlayer {...props} />;
  }
  return doc === null ? (
    <NotOpen what="page" failed={failed} again={again} />
  ) : (
    <Written live={live} doc={withPlace(doc)} packaged={<PackagePlayer {...props} inPage />} />
  );
}
