'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { publishCourseAction } from '../_actions/actions';
import type { PublishResult } from '../_actions/publish';
import { publishedPath } from './model';
import { useDeparture } from './useDeparture';

export interface Publishing {
  busy: boolean;
  /** The answer to the last change, with what was asked. Null until one is made. */
  outcome: { asked: boolean; result: PublishResult } | null;
  change: (published: boolean) => Promise<void>;
}

/**
 * Publishes or unpublishes one course, one change at a time. Publishing leads to its own page.
 * `seen` is the revision of the modules on this page: only that one is published from it.
 */
export function usePublish(id: string, seen?: number): Publishing {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const watchDeparture = useDeparture();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Publishing['outcome']>(null);
  const sending = useRef(false);
  const change = async (published: boolean) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setOutcome(null);
    const hasLeft = watchDeparture();
    const sent = published ? publishCourseAction(id, true, seen) : publishCourseAction(id, false);
    const result = await sent.catch((): PublishResult => ({ kind: 'unreachable' }));
    if (published && result.kind === 'done') {
      // Busy until the next page is there: this one already offers "Unpublish" underneath.
      if (!hasLeft()) {
        router.push(publishedPath(id));
      }
      return;
    }
    if (result.kind === 'modules_changed') {
      // Shows the lessons as they are now, for another look.
      refreshAfterChange(router);
    }
    sending.current = false;
    setBusy(false);
    setOutcome({ asked: published, result });
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  return { busy, outcome, change };
}
