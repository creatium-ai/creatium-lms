'use client';

import { ADMIN_ROLES, type PeopleRoleFilter } from '@open-lms/contracts';
import type { JSX } from 'react';
import { useIsClient } from '../../../../_ui/useIsClient';
import { VisuallyHidden } from '../../../_ui/parts';
import { INVITED, NO_INVITE } from '../_copy/invites';
import { NEVER, STATUS_COPY } from '../_copy/people';
import { LEARNER, roleLabel } from '../_copy/roles';
import { InvitedWhen } from '../_invite/InvitedWhen';
import { lastActiveDay } from './last-active';
import type { PersonRow } from './load';
import * as S from './styles';

export interface PersonProps {
  person: PersonRow;
}

export interface RoleProps extends PersonProps {
  /** The role the list was narrowed to: it is why they are in it, so it is said first. */
  picked: PeopleRoleFilter | null;
}

/** With no role stored they are a learner, as everyone is. */
function rolesOf({ person, picked }: RoleProps): string[] {
  const held = person.roles.length > 0 ? person.roles.map(roleLabel) : [LEARNER];
  const first = held.filter((label) => picked !== null && label === roleLabel(picked));
  return [...new Set([...first, ...held])];
}

/** The strongest role and how many more: "Creator +1". A screen reader hears each of them. */
export function RoleWord(props: RoleProps): JSX.Element {
  const { person } = props;
  const roles = rolesOf(props);
  const isAdmin = ADMIN_ROLES.some((role) => person.roles.includes(role));
  return (
    <S.Word data-tone={isAdmin ? 'good' : undefined}>
      {roles.length === 1 ? (
        roles[0]
      ) : (
        <>
          <span aria-hidden="true">{`${roles[0]} +${roles.length - 1}`}</span>
          <VisuallyHidden>{roles.join(', ')}</VisuallyHidden>
        </>
      )}
    </S.Word>
  );
}

/** What matters more about a person than their role; null for who can sign in. */
function stateOf({ status, invite }: PersonRow): { word: string; bad: boolean } | null {
  if (status === 'active') {
    return null;
  }
  if (status === 'deactivated') {
    return { word: STATUS_COPY.deactivated.label, bad: false };
  }
  if (invite === null) {
    return { word: NO_INVITE, bad: false };
  }
  return invite.problem ? { word: invite.text, bad: true } : { word: INVITED, bad: false };
}

/** The one word a phone has room for. A screen reader hears the role as well. */
export function ShortWord(props: RoleProps): JSX.Element {
  const state = stateOf(props.person);
  return state === null ? (
    <RoleWord {...props} />
  ) : (
    <S.Word data-tone={state.bad ? 'bad' : undefined}>
      {state.word}
      <VisuallyHidden>{`, ${rolesOf(props).join(', ')}`}</VisuallyHidden>
    </S.Word>
  );
}

/** The day they last learned, on the reader's own calendar once the browser has drawn it. */
function LastActive({ at, day }: { at: string; day: string }): JSX.Element {
  const isClient = useIsClient();
  return <time dateTime={at}>{isClient ? lastActiveDay(at, new Date(), 'reader') : day}</time>;
}

/** When they were last active or, for who cannot learn now, why not. */
export function ActiveWord({ person }: PersonProps): JSX.Element {
  const { status, learning, invite } = person;
  if (status === 'invited') {
    return <InvitedWhen invite={invite} />;
  }
  if (status === 'deactivated' || learning === null) {
    return <span>{STATUS_COPY[status].label}</span>;
  }
  return learning.lastActive ? <LastActive {...learning.lastActive} /> : <span>{NEVER}</span>;
}
