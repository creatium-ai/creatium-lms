'use client';

import type { JSX } from 'react';
import { useIsClient } from '../../settings/audit-log/_screen/useIsClient';
import { COURSES_DONE, NO_COURSES, NOT_STARTED, STATUS_COPY, teamsLine } from '../_copy/people';
import { LEARNER, roleLabel, roleOver } from '../_copy/roles';
import { InvitedWhen } from '../_invite/InvitedWhen';
import { lastActiveDay } from './last-active';
import type { Learning, PersonRow } from './load';
import * as S from './styles';

export interface PersonProps {
  person: PersonRow;
}

/** The roles a person holds, a pill each; with none stored they are a learner, as everyone is. */
export function RolePills({ person }: PersonProps): JSX.Element {
  const held = [...person.roles, ...person.over.map(({ role }) => role)];
  const roles = held.length > 0 ? held : [null];
  return (
    <S.RowRoles>
      {roles.map((role) => (
        <S.RolePill key={role ?? LEARNER} data-admin={role === 'admin' || undefined}>
          {role === null ? LEARNER : roleLabel(role)}
        </S.RolePill>
      ))}
    </S.RowRoles>
  );
}

/** Which teams a role is over, for a person who holds one over some of them only. */
export function RoleTeams({ person }: PersonProps): JSX.Element | null {
  return person.over.length === 0 ? null : (
    <S.RoleTeams data-teams>
      {person.over.map((held) => (
        <S.FactLine key={held.role}>{`${roleOver(held.role)} ${teamsLine(held)}`}</S.FactLine>
      ))}
    </S.RoleTeams>
  );
}

// A date keeps its capitals: "Active 12 Mar 2026".
const inSentence = (day: string): string =>
  day.replace(/^(Today|Yesterday)$/, (word) => word.toLowerCase());

interface LastActiveProps {
  at: string;
  day: string;
  /** Other words come before it. */
  follows: boolean;
}

/** The day they last learned, on the reader's own calendar once the browser has drawn it. */
function LastActive({ at, day, follows }: LastActiveProps): JSX.Element {
  const isClient = useIsClient();
  const shown = isClient ? lastActiveDay(at, new Date(), 'reader') : day;
  return (
    <>
      {follows ? 'active ' : 'Active '}
      <time dateTime={at}>{inSentence(shown)}</time>
    </>
  );
}

/** "3 of 4 courses done"; null for a person who was given none. */
const coursesDone = ({ given, done }: Learning): string | null =>
  given > 0 ? `${done} of ${given} ${COURSES_DONE}` : null;

/** How many of their courses are done and when they last learned, as one short line. */
function LearningLine({ learning }: { learning: Learning }): JSX.Element {
  const { lastActive } = learning;
  const done = coursesDone(learning);
  const count = done === null ? '' : `${done}, `;
  if (lastActive !== null) {
    return (
      <>
        {count}
        <LastActive {...lastActive} follows={count !== ''} />
      </>
    );
  }
  return <>{count === '' ? NO_COURSES : `${count}${NOT_STARTED.toLowerCase()}`}</>;
}

/** How they are doing or, for who cannot learn now, why not. */
function StateLine({ person }: PersonProps): JSX.Element {
  const { status, learning, invite } = person;
  const { label } = STATUS_COPY[status];
  const done = learning && coursesDone(learning);
  if (status === 'invited') {
    return (
      <S.FactLine>
        {label} · <InvitedWhen invite={invite} />
        {done === null ? null : ` · ${done}`}
      </S.FactLine>
    );
  }
  if (learning === null) {
    return <S.FactLine>{label}</S.FactLine>;
  }
  if (status === 'active') {
    return (
      <S.FactLine>
        <LearningLine learning={learning} />
      </S.FactLine>
    );
  }
  return (
    <S.FactLine>
      {label}
      {done === null ? null : `, ${done}`}
      {learning.lastActive ? (
        <>
          , last <LastActive {...learning.lastActive} follows />
        </>
      ) : null}
    </S.FactLine>
  );
}

/** What is said of a person besides who they are: their teams, then how they are doing. */
export function RowFacts({ person }: PersonProps): JSX.Element {
  return (
    <S.RowFacts>
      {person.teams.names.length > 0 ? <S.FactLine>{teamsLine(person.teams)}</S.FactLine> : null}
      <StateLine person={person} />
    </S.RowFacts>
  );
}
