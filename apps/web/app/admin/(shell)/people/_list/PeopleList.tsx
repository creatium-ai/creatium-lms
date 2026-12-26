'use client';

import { EmptyState, Notice, SearchIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { ActionLink, Card, VisuallyHidden } from '../../../_ui/parts';
import { SHOW_EVERYONE } from '../_copy/people';
import { ChoiceBar, ChoiceEnd } from '../_choose/ChoiceBar';
import * as Choosing from '../_choose/styles';
import { useChoiceOn, type Choice, type May } from '../_choose/useChoice';
import { useHeight } from '../_choose/useHeight';
import { nobodyWords } from './filter-words';
import { ListPager } from './ListPager';
import { ProblemCard } from './ListProblem';
import { ListResults } from './ListResults';
import { ListToolbar } from './ListToolbar';
import { hasFilters, listHref, PEOPLE_PATH, type ListState } from './list-state';
import type { ListView } from './load';
import { useListNavigation } from './navigation';
import * as S from './styles';

type PeopleView = Extract<ListView, { kind: 'people' }>;

export interface PeopleListProps {
  view: ListView;
  /** The address asked for a search the API would refuse; everyone is shown instead. */
  refusedSearch?: boolean;
  /** What the viewer may do with several people at once; the API decides in the end. */
  may?: May;
}

const NOTHING: May = { enrol: false, group: false };
const RECOVERED = 'That page link no longer works, so this is the first page.';
const REFUSED_SEARCH =
  'That search could not be run, so everyone is shown. A search can be up to 100 characters.';

function Empty({ state }: { state: ListState }): JSX.Element {
  if (state.after !== null) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No more people"
        body="This page is past the end of the list."
        action={
          <ActionLink href={listHref({ ...state, after: null })}>Go to the first page</ActionLink>
        }
      />
    );
  }
  if (hasFilters(state)) {
    return (
      <EmptyState
        icon={<SearchIcon />}
        title={nobodyWords(state)}
        action={<ActionLink href={PEOPLE_PATH}>{SHOW_EVERYONE}</ActionLink>}
      />
    );
  }
  return (
    <EmptyState
      icon={<UsersIcon />}
      title="No people yet"
      body="People you invite are listed here."
    />
  );
}

function summaryOf({ people, state }: PeopleView): string {
  if (people.length === 0) {
    return hasFilters(state) ? 'No one matches.' : 'No people to show.';
  }
  return people.length === 1 ? '1 person shown.' : `${people.length} people shown.`;
}

/** What the address asked for that could not be shown, and what is shown instead. */
function AddressNotice(props: { view: PeopleView; refusedSearch: boolean }): JSX.Element | null {
  const text = [props.view.recovered && RECOVERED, props.refusedSearch && REFUSED_SEARCH].find(
    (line): line is string => typeof line === 'string',
  );
  return text === undefined ? null : (
    <Notice tone="warning" role="status">
      {text}
    </Notice>
  );
}

/** Search and filters help with a list that has people, or could have; not with lost access. */
function searchable(view: ListView): boolean {
  if (view.kind === 'problem') {
    return view.problem.kind !== 'forbidden' && view.problem.kind !== 'session';
  }
  return view.people.length > 0 || view.state.after !== null || hasFilters(view.state);
}

/** People are shown, but not the ones the address asked for. */
const namesOther = (view: ListView, refusedSearch: boolean): boolean =>
  view.kind === 'people' && (view.recovered || refusedSearch);

/** What stands where the list goes: the people, that there are none, or why they are missing. */
interface ShownProps {
  view: ListView;
  busy: boolean;
  choice: Choice | null;
}

function Shown({ view, busy, choice }: ShownProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} />
      </div>
    );
  }
  return view.people.length > 0 ? (
    <ListResults people={view.people} picked={view.state.role} busy={busy} choice={choice} />
  ) : (
    <Card>
      <Empty state={view.state} />
    </Card>
  );
}

/**
 * The people list: search, filters, one page of people and the way to the next. When a page
 * cannot be loaded only its place changes, so what was typed and where focus is stay.
 */
export function PeopleList(props: PeopleListProps): JSX.Element {
  const { view, refusedSearch = false, may = NOTHING } = props;
  const { state } = view;
  const { pending, go } = useListNavigation(state);
  const { results, paging, page, change } = usePaging(view, go, pending);
  const people = view.kind === 'people' ? view : null;
  const chosen = useChoiceOn(view, may);
  const bar = useHeight();
  useCleanAddress(namesOther(view, refusedSearch), listHref(state));
  return (
    <S.ListStack>
      <Choosing.Head>
        {searchable(view) ? <ListToolbar state={state} go={change} /> : null}
        <ChoiceBar {...chosen} onLeft={() => results.current?.focus()} height={bar.ref} />
      </Choosing.Head>
      {people ? <AddressNotice view={people} refusedSearch={refusedSearch} /> : null}
      <S.Results ref={results} tabIndex={-1} role="region" aria-label="People list">
        <Shown view={view} busy={pending} choice={chosen.choice} />
      </S.Results>
      {people?.people.length ? (
        <ListPager
          state={state}
          count={people.people.length}
          next={people.next}
          pending={pending}
          paging={paging}
          onPage={page}
        />
      ) : null}
      <ChoiceEnd {...chosen} room={bar.height} />
      <VisuallyHidden role="status">
        {pending ? 'Loading people.' : people && summaryOf(people)}
      </VisuallyHidden>
    </S.ListStack>
  );
}
