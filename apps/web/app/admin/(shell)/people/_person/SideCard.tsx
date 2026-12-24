'use client';

import type { Person } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { AccountSection } from './AccountSection';
import { GroupsSection } from './GroupsSection';
import * as L from './layout';
import type { PersonGroupsView } from './person-groups';
import { RolesDialog } from './RolesDialog';
import { RolesSection } from './RolesSection';
import type { Abilities, Viewer } from './rules';
import type { TeamRolesView } from './team-roles';
import type { PersonChanges } from './usePersonChanges';

export interface SideCardProps {
  person: Person;
  viewer: Viewer;
  abilities: Abilities;
  changes: PersonChanges;
  teamRoles?: TeamRolesView | null;
  groups?: PersonGroupsView | null;
}

/** What a person is here: their roles, groups and account, and the ways to change them. */
export function SideCard(props: SideCardProps): JSX.Element {
  const { person, viewer, abilities, changes, teamRoles, groups } = props;
  const [open, setOpen] = useState(false);
  const canManage = abilities.canManageRoles;
  return (
    <L.Side>
      <RolesSection {...{ person, canManage, changes, teamRoles }} />
      {groups ? <GroupsSection view={groups} /> : null}
      <AccountSection {...{ person, abilities, changes }}>
        {canManage ? (
          <TouchButton variant="secondary" onClick={() => setOpen(true)}>
            Change roles
          </TouchButton>
        ) : null}
      </AccountSection>
      {canManage ? (
        <RolesDialog {...{ person, viewer, changes, open }} onClose={() => setOpen(false)} />
      ) : null}
    </L.Side>
  );
}
