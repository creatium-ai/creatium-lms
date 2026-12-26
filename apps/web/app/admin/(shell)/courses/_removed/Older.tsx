'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type RefObject } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { VisuallyHidden } from '../../../_ui/parts';
import { olderFailed, REMOVED_COPY as C, shownText } from './copy';
import type { RemovedList } from './useRemovedList';

export interface OlderProps {
  removed: RemovedList;
  rows: RefObject<HTMLUListElement | null>;
}

/**
 * The button goes away with the last page. The first lesson that came has the focus then, or the
 * list when none did.
 */
function useMore({ removed: { list, more }, rows }: OlderProps): () => void {
  const shown = useRef(0);
  const before = useRef(list.next);
  useEffect(() => {
    const wasLast = before.current !== null && list.next === null;
    before.current = list.next;
    if (wasLast && document.activeElement === document.body) {
      const row = rows.current?.children[shown.current];
      (row?.querySelector('button') ?? rows.current)?.focus();
    }
  }, [list.next, rows]);
  return () => {
    shown.current = list.lessons.length;
    void more();
  };
}

/** What ends the list: the way to older lessons, and why they did not come. */
export function Older(props: OlderProps): JSX.Element {
  const { list, loading, failure } = props.removed;
  const more = useMore(props);
  const isAsked = useRef(false);
  isAsked.current ||= loading;
  const hasMore = list.next !== null;
  return (
    <>
      {hasMore && failure ? (
        <Notice tone="warning" role="alert">
          {olderFailed(failure)}
        </Notice>
      ) : null}
      {hasMore ? (
        <TouchButton variant="secondary" loading={loading} onClick={more}>
          {failure ? C.again : C.more}
        </TouchButton>
      ) : null}
      <VisuallyHidden aria-live="polite">
        {isAsked.current && !failure ? shownText(list.lessons.length, loading) : null}
      </VisuallyHidden>
    </>
  );
}
