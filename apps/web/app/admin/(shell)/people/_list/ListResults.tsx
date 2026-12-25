'use client';

import type { PeopleRoleFilter } from '@open-lms/contracts';
import {
  ChevronRightIcon,
  RowList,
  type RowListTick,
  type TableColumn,
  type TableSelection,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { CalmTable, CompactOnly, LastFact, OpenerLink, RoomyOnly } from '../../../_ui/calm-list';
import { ShellLink } from '../../../_ui/parts';
import * as Choosing from '../_choose/styles';
import type { Choice } from '../_choose/useChoice';
import { LAST_LEARNED, NAME, ROLE, STATUS, TEAM, teamsLine } from '../_copy/people';
import { PEOPLE_PATH } from './list-state';
import type { PersonRow } from './load';
import { ActiveWord, RoleWord, ShortWord, type PersonProps } from './PersonFacts';
import * as S from './styles';

const CAPTION = 'People';

export const personHref = (id: string): string => `${PEOPLE_PATH}/${id}`;

/** A person without a name goes by their email, on one line and never broken in a word. */
const Name = ({ person }: PersonProps): JSX.Element => (
  <>{person.name ?? <S.OneLine>{person.email}</S.OneLine>}</>
);

/** Who it is, with the email of a person who has a name under it. */
const Who = ({ person }: PersonProps): JSX.Element => (
  <S.Who>
    <OpenerLink href={personHref(person.id)}>
      <Name person={person} />
    </OpenerLink>
    {person.name === null ? null : <S.EmailLine>{person.email}</S.EmailLine>}
  </S.Who>
);

const columnsFor = ({ people, picked }: ListResultsProps): TableColumn<PersonRow>[] => [
  { key: 'name', header: NAME, width: '40%', cell: (person) => <Who person={person} /> },
  { key: 'role', header: ROLE, cell: (person) => <RoleWord person={person} picked={picked} /> },
  { key: 'team', header: TEAM, cell: ({ teams }) => <S.Teams>{teamsLine(teams)}</S.Teams> },
  {
    key: 'active',
    // A viewer who may not see how people learn is told only who can sign in.
    header: people.some(({ learning }) => learning !== null) ? LAST_LEARNED : STATUS,
    cell: (person) => (
      <LastFact>
        <ActiveWord person={person} />
        <ChevronRightIcon size={16} />
      </LastFact>
    ),
  },
];

export interface ListResultsProps {
  people: readonly PersonRow[];
  /** The role the list was narrowed to. */
  picked: PeopleRoleFilter | null;
  /** The next people are on their way; these stay, dimmed. */
  busy: boolean;
  /** Who is ticked; null for a viewer who may do nothing with several. */
  choice?: Choice | null;
}

const nameOf = (person: PersonRow): string => person.name ?? person.email;

const selectionOf = ({ choice }: ListResultsProps): TableSelection | undefined =>
  choice
    ? {
        selected: [...choice.chosen.keys()],
        onChange: choice.choose,
        unavailable: choice.unavailable,
      }
    : undefined;

function tickOf(person: PersonRow, choice: Choice): RowListTick {
  const ids = [...choice.chosen.keys()];
  return {
    label: `Select ${nameOf(person)}`,
    checked: choice.chosen.has(person.id),
    onChange: (on) =>
      choice.choose(on ? [...ids, person.id] : ids.filter((id) => id !== person.id)),
    unavailable: choice.unavailable(person.id),
  };
}

/** One page of people: a table where there is room, a list of rows on a phone. A row opens them. */
export function ListResults(props: ListResultsProps): JSX.Element {
  const { people, picked, busy, choice } = props;
  return (
    <>
      <RoomyOnly>
        <CalmTable
          caption={CAPTION}
          columns={columnsFor(props)}
          rows={people}
          getRowId={(person) => person.id}
          getRowLabel={nameOf}
          selection={selectionOf(props)}
          busy={busy}
        />
      </RoomyOnly>
      <CompactOnly aria-busy={busy || undefined}>
        <Choosing.Ticked>
          <RowList
            aria-label={CAPTION}
            linkComponent={ShellLink}
            items={people.map((person) => ({
              key: person.id,
              title: <Name person={person} />,
              badge: <ShortWord person={person} picked={picked} />,
              href: personHref(person.id),
              select: choice ? tickOf(person, choice) : undefined,
            }))}
          />
        </Choosing.Ticked>
      </CompactOnly>
    </>
  );
}
