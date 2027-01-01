import type { Badge, BadgePerson } from '@open-lms/contracts';
import { Button, ConfirmDialog, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../../_list/navigation';
import { Pager } from '../../../../_list/Pager';
import { usePaging, type Paging } from '../../../../_list/paging';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ListStack, Results } from '../../../../_list/styles';
import { VisuallyHidden } from '../../../../_ui/parts';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import * as Rows from '../../sign-in/_screen/styles';
import * as C from '../_copy';
import { peopleHref, type PeopleState } from '../_state/address';
import type { PeopleView } from '../_state/people';
import { GiveBadge } from './GiveBadge';
import * as S from './styles';
import { useHolders, type Holders } from './useHolders';

const { PEOPLE, TAKE } = C;

function PersonRow({ person, holders }: { person: BadgePerson; holders: Holders }): JSX.Element {
  const { id, name, email } = person;
  const shown = C.nameOf(person);
  return (
    <Rows.Row>
      <Rows.TokenText>
        <Rows.Name>{shown}</Rows.Name>
        <Rows.Facts>
          {name === null ? null : <span>{email}</span>}
          <span>{C.howText(person)}</span>
        </Rows.Facts>
      </Rows.TokenText>
      <Rows.RowActions>
        <Button
          size="sm"
          variant="tertiary"
          disabled={holders.changes.pending}
          onClick={() => holders.taking.ask({ id, name: shown })}
        >
          {TAKE.button} <VisuallyHidden>from {shown}</VisuallyHidden>
        </Button>
      </Rows.RowActions>
    </Rows.Row>
  );
}

interface PeopleRowsProps {
  id: string;
  view: PeopleView;
  holders: Holders;
}

function PeopleRows({ id, view, holders }: PeopleRowsProps): JSX.Element {
  if (view.kind === 'problem') {
    const clearHref = peopleHref(id, { after: null });
    return <ProblemCard rows={PEOPLE.rows} clearHref={clearHref} problem={view.problem} />;
  }
  return view.rows.length > 0 ? (
    <Rows.WideRows aria-label={PEOPLE.title}>
      {view.rows.map((person) => (
        <PersonRow key={person.id} person={person} holders={holders} />
      ))}
    </Rows.WideRows>
  ) : (
    <S.Soft>{PEOPLE.nobody}</S.Soft>
  );
}

interface PagesProps {
  id: string;
  view: Extract<PeopleView, { kind: 'rows' }>;
  pending: boolean;
  paging: Paging<PeopleState>;
}

function Pages({ id, view, pending, paging }: PagesProps): JSX.Element {
  const { state, next, total, rows } = view;
  const filters = peopleHref(id, { after: null });
  const place = { key: 'lms_badge_people', filters, after: state.after, next };
  return (
    <Pager
      label={PEOPLE.pager}
      countText={C.peopleText(total ?? rows.length)}
      onFirstPage={state.after === null}
      previous={usePreviousPage(place)}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
      touch
    />
  );
}

/** Who has a badge. An admin gives it to one person here, or takes it back. */
export function BadgePeople({ badge, view }: { badge: Badge; view: PeopleView }): JSX.Element {
  const { id, active } = badge;
  const holders = useHolders(id);
  const { taking } = holders;
  const { pending, go } = useListNavigation(view.state, (state) => peopleHref(id, state));
  const paging = usePaging(view, go, pending);
  return (
    <SectionCard title={PEOPLE.title} actions={active ? <GiveBadge holders={holders} /> : null}>
      <ListStack>
        <ChangeNotice changes={holders.changes} shown={view} />
        <Results
          ref={paging.results}
          tabIndex={-1}
          role="region"
          aria-label={PEOPLE.title}
          aria-busy={pending || undefined}
        >
          <PeopleRows id={id} view={view} holders={holders} />
        </Results>
        {view.kind === 'rows' && view.rows.length > 0 ? (
          <Pages id={id} view={view} pending={pending} paging={paging} />
        ) : null}
        <VisuallyHidden role="status">{pending ? PEOPLE.loading : ''}</VisuallyHidden>
      </ListStack>
      <ConfirmDialog
        open={taking.open}
        tone="danger"
        title={TAKE.title}
        message={TAKE.message}
        confirmLabel={TAKE.button}
        onClose={taking.close}
        onConfirm={holders.take}
      />
    </SectionCard>
  );
}
