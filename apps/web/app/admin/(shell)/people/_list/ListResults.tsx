'use client';

import { Avatar } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { nameOf } from '../_copy/people';
import { InviteMenu } from '../_invite/InviteMenu';
import type { InviteActions } from '../_invite/useInviteActions';
import { PEOPLE_PATH } from './list-state';
import type { PersonRow } from './load';
import { RolePills, RoleTeams, RowFacts, type PersonProps } from './PersonFacts';
import * as S from './styles';

const CAPTION = 'People';

export const personHref = (id: string): string => `${PEOPLE_PATH}/${id}`;

/** Who it is. A person without a name goes by their email, not said twice. */
function Who({ person }: PersonProps): JSX.Element {
  return (
    <S.RowWho>
      <S.NameLink href={personHref(person.id)}>{nameOf(person)}</S.NameLink>
      {person.name === null ? null : <S.EmailLine>{person.email}</S.EmailLine>}
    </S.RowWho>
  );
}

interface InviteActionsOfProps {
  person: PersonRow;
  invites: InviteActions;
}

/** The invite menu, for a person whose invite the viewer may change; nothing for anyone else. */
function InviteActionsOf({ person, invites }: InviteActionsOfProps): JSX.Element | null {
  if (!person.invitable) {
    return null;
  }
  const who = { ...person, invited: person.invite !== null };
  return (
    <S.RowMenu>
      <InviteMenu person={who} actions={invites} touch />
    </S.RowMenu>
  );
}

export interface ListResultsProps {
  people: readonly PersonRow[];
  /** The next people are on their way; these stay, dimmed. */
  busy: boolean;
  /** Sending an invite again and cancelling it; null for a viewer who may not. */
  invites: InviteActions | null;
}

/** One page of people: a row each, on one card where there is room for one. */
export function ListResults({ people, busy, invites }: ListResultsProps): JSX.Element {
  return (
    <S.ListCard aria-busy={busy || undefined}>
      <S.Rows aria-label={CAPTION}>
        {people.map((person) => (
          <S.PersonLine key={person.id} data-over={person.over.length > 0 || undefined}>
            <Avatar name={nameOf(person)} />
            <Who person={person} />
            <RowFacts person={person} />
            <RolePills person={person} />
            <RoleTeams person={person} />
            {invites ? <InviteActionsOf person={person} invites={invites} /> : null}
          </S.PersonLine>
        ))}
      </S.Rows>
    </S.ListCard>
  );
}
