'use client';

import type { Person } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { AccountCard, StatusSection } from './AccountSection';
import { JobTitle, type JobView } from './JobTitle';
import { GroupsSection } from './GroupsSection';
import * as L from './layout';
import type { OwnFieldsView } from './load-own-fields';
import { OwnFieldsSection } from './OwnFieldsSection';
import type { PersonGroupsView } from './person-groups';
import { RolesDialog } from './RolesDialog';
import { RolesSection } from './RolesSection';
import { cannotBeGiven, type Abilities, type Viewer } from './rules';
import type { TeamRolesView } from './team-roles';
import { TeamsSection } from './TeamsSection';
import { WorkSection } from './WorkSection';
import type { Outcome, PersonChanges } from './usePersonChanges';

export interface SideCardProps {
  person: Person;
  viewer: Viewer;
  abilities: Abilities;
  changes: PersonChanges;
  teamRoles?: TeamRolesView | null;
  groups?: PersonGroupsView | null;
  job?: JobView;
  ownFields?: OwnFieldsView | null;
  /** Left out while it is being changed, or for who is not told of it. */
  work?: Person['work'];
}

/** Whether the role switches are open, and whether the last answer came while they were not. */
function useRolesDialog({ outcome }: PersonChanges) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Outcome | null>(null);
  const close = (): void => {
    setSeen(outcome);
    setOpen(false);
  };
  return { open, unseen: !open && outcome !== seen, show: () => setOpen(true), close };
}

/** What a person is here: their roles, teams, groups and account, and the ways to change them. */
export function SideCard(props: SideCardProps): JSX.Element {
  const { person, viewer, abilities, changes, teamRoles, groups, ownFields, work } = props;
  const { open, unseen, show, close } = useRolesDialog(changes);
  const canManage = abilities.canManageRoles;
  return (
    <L.SideColumn>
      <L.Side>
        {props.job && (
          <JobTitle
            key={person.status}
            id={person.id}
            job={props.job}
            clearOnly={cannotBeGiven(person)}
            manage={viewer.permissions.includes('org.manage')}
          />
        )}
        {work ? <WorkSection work={work} /> : null}
        {ownFields ? (
          <OwnFieldsSection
            view={ownFields}
            values={person.ownFields ?? []}
            canEdit={abilities.canEdit}
          />
        ) : null}
        <RolesSection
          {...{ person, changes, unseen, teamRoles }}
          onChange={canManage ? show : null}
        />
        {person.teams ? <TeamsSection teams={person.teams} /> : null}
        {groups ? <GroupsSection view={groups} /> : null}
        <StatusSection person={person} canDownload={abilities.canDownloadData} />
      </L.Side>
      <AccountCard {...{ person, abilities, changes }} />
      {canManage ? <RolesDialog {...{ person, viewer, changes, open }} onClose={close} /> : null}
    </L.SideColumn>
  );
}
