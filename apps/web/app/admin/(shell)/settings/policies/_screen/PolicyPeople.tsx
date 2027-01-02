import type { CompanyPolicy, PolicyPerson } from '@open-lms/contracts';
import { Button, Notice, SectionCard, ToggleGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useDayText } from '../../../../../_policies/useDayText';
import { useListNavigation, usePreviousPage } from '../../../../_list/navigation';
import { Pager } from '../../../../_list/Pager';
import { usePaging, type Paging } from '../../../../_list/paging';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ListStack, Results } from '../../../../_list/styles';
import { VisuallyHidden } from '../../../../_ui/parts';
import { useFileExport } from '../../../../_ui/useFileExport';
import * as Rows from '../../sign-in/_screen/styles';
import * as C from '../_copy';
import { peopleHref, type PeopleState } from '../_state/address';
import type { PeopleView } from '../_state/people';
import * as S from './styles';

const { PEOPLE } = C;

function PersonRow({ person }: { person: PolicyPerson }): JSX.Element {
  const { name, email, acceptedAt, acceptedVersion } = person;
  const dayOf = useDayText({ dayFirst: true });
  return (
    <Rows.Row>
      <Rows.TokenText>
        <Rows.Name>{name ?? email}</Rows.Name>
        {name === null ? null : (
          <Rows.Facts>
            <span>{email}</span>
          </Rows.Facts>
        )}
      </Rows.TokenText>
      <S.When>{acceptedAt ? C.acceptedOn(acceptedAt, acceptedVersion, dayOf) : PEOPLE.no}</S.When>
    </Rows.Row>
  );
}

function PeopleRows({ policy, view }: { policy: CompanyPolicy; view: PeopleView }): JSX.Element {
  const { state } = view;
  if (view.kind === 'problem') {
    const clearHref = peopleHref(policy.id, { show: null, after: null });
    return <ProblemCard rows={PEOPLE.rows} clearHref={clearHref} problem={view.problem} />;
  }
  return view.rows.length > 0 ? (
    <Rows.WideRows aria-label={PEOPLE.title}>
      {view.rows.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
    </Rows.WideRows>
  ) : (
    <S.Soft>{C.nobodyText(policy, state.show ?? 'all')}</S.Soft>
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
  const filters = peopleHref(id, { ...state, after: null });
  const place = { key: 'lms_policy_people', filters, after: state.after, next };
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

type ShownProps = Pick<PagesProps, 'pending' | 'paging'> & {
  policy: CompanyPolicy;
  view: PeopleView;
};

/** The part of the people that was asked for, and the way to the rest. */
function Shown({ policy, view, pending, paging }: ShownProps): JSX.Element {
  const show = (value: string): void =>
    paging.change(
      () => ({ show: value === 'yes' || value === 'no' ? value : null, after: null }),
      'replace',
    );
  return (
    <>
      {C.isAsked(policy) ? (
        <ToggleGroup
          aria-label={PEOPLE.show}
          options={C.SHOWS}
          value={view.state.show ?? 'all'}
          onChange={show}
        />
      ) : null}
      <Results
        ref={paging.results}
        tabIndex={-1}
        role="region"
        aria-label={PEOPLE.title}
        aria-busy={pending || undefined}
      >
        <PeopleRows policy={policy} view={view} />
      </Results>
      {view.kind === 'rows' && view.rows.length > 0 ? (
        <Pages id={policy.id} view={view} pending={pending} paging={paging} />
      ) : null}
      <VisuallyHidden role="status">{pending ? PEOPLE.loading : ''}</VisuallyHidden>
    </>
  );
}

/** Who accepted a policy, and who did not yet when they are asked, with all of them as a file. */
export function PolicyPeople(props: { policy: CompanyPolicy; view: PeopleView }): JSX.Element {
  const { policy, view } = props;
  const { id } = policy;
  const { pending, go } = useListNavigation(view.state, (state) => peopleHref(id, state));
  const paging = usePaging(view, go, pending);
  const file = useFileExport(`${C.policyPath(id)}/export`, 'policy-people');
  return (
    <SectionCard
      title={PEOPLE.title}
      description={C.isAsked(policy) ? C.countText(policy) : C.acceptedBefore(policy)}
      actions={
        <Button variant="secondary" loading={file.busy} onClick={file.run}>
          {PEOPLE.csv}
        </Button>
      }
    >
      <ListStack>
        {file.problem ? (
          <Notice tone="warning" role="alert">
            {C.FILE_PROBLEMS[file.problem]}
          </Notice>
        ) : null}
        <Shown {...props} pending={pending} paging={paging} />
      </ListStack>
    </SectionCard>
  );
}
