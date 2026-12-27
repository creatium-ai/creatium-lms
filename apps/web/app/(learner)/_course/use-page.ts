'use client';

import type { PageDoc } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isTransient } from '../_client/learner-api';
import type { LivePlayable } from './use-course';

export interface OpenPage {
  doc: PageDoc | null;
  failed: boolean;
  again: () => void;
}

/**
 * The words of a page. Choosing the lesson is what opens it: there is nothing to play, so nobody
 * is asked to press once more.
 */
export function usePage({ launch, took, fail }: LivePlayable): OpenPage {
  const [doc, setDoc] = useState<PageDoc | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const again = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setFailed(false);
    const result = await launch();
    busy.current = false;
    if (result.ok) {
      setDoc(result.data.page ?? null);
      setFailed(result.data.page === undefined);
      took(result.data.attempt);
    } else if (isTransient(result.failure)) {
      setFailed(true);
    } else {
      fail(result.failure);
    }
  }, [launch, took, fail]);
  const opened = useRef(false);
  useEffect(() => {
    // Once: `launch` can become another function while the page is read.
    if (!opened.current) {
      opened.current = true;
      void again();
    }
  }, [again]);
  return { doc, failed, again: () => void again() };
}
