'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { LIST_COPY } from '../_copy/courses';
import { DELETE_COPY } from '../_copy/delete';
import { DELETED_COPY } from '../_deleted/copy';
import { DELETED_PATH } from '../_deleted/deleted-state';

export interface ListNoticesProps {
  /** The address named a page that is no longer there. */
  recovered: boolean;
  refusedSearch: boolean;
  /** The course the person came from was just deleted. */
  deleted: boolean;
}

/** What was just done, and why the list is not the one the address asked for. */
export function ListNotices({ recovered, refusedSearch, deleted }: ListNoticesProps): JSX.Element {
  return (
    <>
      {deleted ? (
        <Notice
          tone="info"
          role="status"
          action={<ActionLink href={DELETED_PATH}>{DELETED_COPY.seeDeleted}</ActionLink>}
        >
          {DELETE_COPY.done}
        </Notice>
      ) : null}
      {recovered ? <Notice tone="info">{LIST_COPY.recovered}</Notice> : null}
      {refusedSearch ? <Notice tone="warning">{LIST_COPY.refusedSearch}</Notice> : null}
    </>
  );
}
