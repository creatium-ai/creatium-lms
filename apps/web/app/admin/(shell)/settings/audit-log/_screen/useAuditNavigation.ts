'use client';

import { useEffect, useRef } from 'react';
import { useListNavigation } from '../../../../_list/navigation';
import { usePaging, type Paging } from '../../../../_list/paging';
import { auditHref, withFilters, type AuditState } from '../_state/address';
import type { AuditView } from '../_state/load';
import type { FilterChange } from './Filters';

export interface AuditNavigation {
  /** True from a change of filter or page until its records are on screen. */
  pending: boolean;
  paging: Paging<AuditState>;
  filter: (change: FilterChange) => void;
  /** The control about to be used goes away with its answer, so the records take the focus. */
  focusNext: () => void;
}

/** Every filter and page is a change of address, built on the last one asked for. */
export function useAuditNavigation(view: AuditView): AuditNavigation {
  const { state } = view;
  const { pending, go } = useListNavigation(state, auditHref);
  const paging = usePaging(view, go, pending);
  const leaving = useRef(false);
  const { results } = paging;
  useEffect(() => {
    if (leaving.current) {
      leaving.current = false;
      results.current?.focus();
    }
  }, [view, results]);
  const focusNext = (): void => {
    leaving.current = true;
  };
  const filter = (change: FilterChange): void =>
    paging.change((asked) => withFilters(asked, change), 'push');
  return { pending, paging, filter, focusNext };
}
