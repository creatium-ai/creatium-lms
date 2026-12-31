'use client';

import { NO_ROLE } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../_list/navigation';
import { Pager, type PagerProps } from '../../../_list/Pager';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { Results } from '../../../_list/styles';
import { TouchSized } from '../../../_list/TouchSized';
import type { Viewer } from '../../people/_person/rules';
import * as C from '../_copy/screen';
import { rolesHref, type RolesState } from '../_state/address';
import type { HoldersView } from '../_state/load';
import { AdminReviewScope } from './AdminRemoveButton';
import { HolderRow } from './HolderRow';
import * as S from './styles';
import { WhoLine } from './WhoLine';

const TRAIL_KEY = 'lms_role_holders_trail';

export interface HoldersListProps {
  state: RolesState;
  view: Extract<HoldersView, { kind: 'people' }>;
  viewer: Viewer;
  onDone: (message: string) => void;
}

function OnePage({ state, view, viewer, onDone }: HoldersListProps): JSX.Element {
  const { role, after } = state;
  if (view.people.length === 0) {
    return <S.Small>{after === null ? C.noHolders(role) : C.PAST_END}</S.Small>;
  }
  return (
    <AdminReviewScope>
      <S.HolderList aria-label={C.holdersCaption(role)}>
        {view.people.map((person) =>
          // Nobody is given "no role", so there is nothing to take away either.
          role === NO_ROLE ? (
            <S.Holder key={person.id}>
              <WhoLine person={person} />
            </S.Holder>
          ) : (
            <HolderRow
              key={person.id}
              person={person}
              role={role}
              viewer={viewer}
              onDone={onDone}
            />
          ),
        )}
      </S.HolderList>
    </AdminReviewScope>
  );
}

/** The way to the other pages, at a thumb's size where the page is as narrow as a phone. */
function HolderPages(props: Omit<PagerProps, 'label' | 'touch'>): JSX.Element {
  return (
    <TouchSized>{(touch) => <Pager {...props} label={C.HOLDER_PAGES} touch={touch} />}</TouchSized>
  );
}

/** One page of the people who hold the role, and the way to the others. */
export function HoldersList(props: HoldersListProps): JSX.Element {
  const { state, view } = props;
  const { pending, go } = useListNavigation(state, rolesHref);
  const { results, paging, page } = usePaging(view, go, pending);
  const previous = usePreviousPage({
    key: TRAIL_KEY,
    filters: rolesHref({ role: state.role, after: null, unit: null }),
    after: state.after,
    next: view.next,
  });
  useCleanAddress(view.recovered, rolesHref(state));
  return (
    <>
      {view.recovered ? (
        <Notice tone="warning" role="status">
          {C.RECOVERED}
        </Notice>
      ) : null}
      <Results ref={results} tabIndex={-1} role="region" aria-label={C.HOLDERS_REGION}>
        <OnePage {...props} />
      </Results>
      {state.after === null && view.next === null ? null : (
        <HolderPages
          countText={C.pageCount(view.people.length)}
          onFirstPage={state.after === null}
          previous={previous}
          next={view.next}
          pending={pending}
          paging={paging}
          onPage={page}
        />
      )}
    </>
  );
}
