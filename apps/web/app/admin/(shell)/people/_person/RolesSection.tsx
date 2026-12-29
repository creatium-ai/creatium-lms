'use client';

import type { Person } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { LEARNER, LEARNER_ALLOWS, roleLabel } from '../_copy/roles';
import { ActionMessage, placeOf } from './ActionMessage';
import { TouchButton } from '../../../_ui/TouchButton';
import { HeldRole } from './HeldRole';
import * as L from './layout';
import * as S from './styles';
import { TeamRoles } from './TeamRoles';
import type { TeamRolesView } from './team-roles';
import type { PersonChanges } from './usePersonChanges';

/**
 * The answer to the last role change, for a page that shows no role switches: the refusal that took
 * them away, or an answer that came after their dialog was closed, is still the thing to read.
 */
function LastRoleAnswer({ changes }: { changes: PersonChanges }): JSX.Element | null {
  const action = changes.outcome?.action;
  return action?.kind === 'give_role' || action?.kind === 'remove_role' ? (
    <ActionMessage changes={changes} place={placeOf(action)} />
  ) : null;
}

/** With no stored role a person is a learner, said the way a held role is. */
function LearnerRole(): JSX.Element {
  return (
    <S.RoleItem>
      <S.RoleName>{LEARNER}</S.RoleName>
      <S.Small>{LEARNER_ALLOWS}</S.Small>
    </S.RoleItem>
  );
}

function ReadOnlyRoles({ person }: { person: Person }): JSX.Element {
  return (
    <S.RoleList aria-label="Roles">
      {person.roles.length === 0 ? <LearnerRole /> : null}
      {person.roles.map(({ role }) => (
        <HeldRole key={role} person={person} role={role} />
      ))}
    </S.RoleList>
  );
}

export interface RolesSectionProps {
  person: Person;
  /** Opens the roles, which says what each of them allows; null for who may not change them. */
  onChange: (() => void) | null;
  changes: PersonChanges;
  /** The last answer has not been shown with the switches, so it is shown here. */
  unseen: boolean;
  /** The roles held over teams; left out for a viewer who may not see them. */
  teamRoles?: TeamRolesView | null;
}

const namesOf = ({ roles }: Person): string =>
  roles.length === 0 ? LEARNER : roles.map(({ role }) => roleLabel(role)).join(', ');

/** The roles a person holds: their names for who may change them, else with what each allows. */
export function RolesSection(props: RolesSectionProps): JSX.Element {
  const { person, onChange, changes, unseen, teamRoles } = props;
  const title = useId();
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>Roles</L.SideTitle>
      {onChange ? (
        <S.Stack>
          <S.Small>{namesOf(person)}</S.Small>
          {unseen ? <LastRoleAnswer changes={changes} /> : null}
        </S.Stack>
      ) : (
        <S.Stack>
          <ReadOnlyRoles person={person} />
          <LastRoleAnswer changes={changes} />
        </S.Stack>
      )}
      {teamRoles ? <TeamRoles view={teamRoles} /> : null}
      {onChange ? (
        <L.SideButtons>
          <TouchButton variant="secondary" onClick={onChange}>
            Change roles
          </TouchButton>
        </L.SideButtons>
      ) : null}
    </L.SideBlock>
  );
}
