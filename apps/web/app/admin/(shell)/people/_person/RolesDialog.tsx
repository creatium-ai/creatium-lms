'use client';

import type { Person, Role } from '@open-lms/contracts';
import { ArrowRightIcon, Button, ConfirmDialog, Dialog, Switch } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { nameOf } from '../_copy/people';
import { ROLE_BLOCK_COPY } from '../_copy/reasons';
import {
  andTheirInvite,
  describeRole,
  giveRoleMessage,
  roleLabel,
  rolesShown,
  sourcesNote,
} from '../_copy/roles';
import { ActionLink } from '../../../_ui/parts';
import { ROLES_PATH } from '../../roles/_state/address';
import { ActionMessage } from './ActionMessage';
import { HeldRole, sourcesOf, unknownRoles } from './HeldRole';
import { roleBlocked, type RoleBlock, type Viewer } from './rules';
import * as S from './styles';
import type { PersonChanges } from './usePersonChanges';

const DESCRIPTION = 'They apply across the whole organization. A person can have more than one.';

/** Those are given for one team at a time, on a page of their own. */
const OVER_TEAMS = 'Change roles over teams';

interface RoleRowProps {
  person: Person;
  viewer: Viewer;
  role: Role;
  changes: PersonChanges;
  onGive: (role: Role) => void;
}

/** Why the switch is off, or what else gives the role. */
function noteFor(person: Person, role: Role, block: RoleBlock | null): string | null {
  // Where a synced role came from says more than that it is not given by hand.
  return block === null || block === 'not_by_hand'
    ? sourcesNote(sourcesOf(person, role))
    : ROLE_BLOCK_COPY[block];
}

/** What the role allows, then why its switch is off or where else the role comes from. */
function describedWith(role: Role, note: string | null): ReactNode {
  return (
    <>
      {describeRole(role)}
      {note ? <S.SwitchNote>{note}</S.SwitchNote> : null}
    </>
  );
}

function RoleRow({ person, viewer, role, changes, onGive }: RoleRowProps): JSX.Element {
  const held = sourcesOf(person, role).length > 0;
  const block = roleBlocked(viewer, person, role);
  const note = noteFor(person, role, block);
  const toggle = (on: boolean): void => {
    // Still focusable while another change is on its way, so the keyboard does not lose its place.
    if (changes.pending !== null) {
      return;
    }
    if (on) {
      onGive(role);
    } else {
      void changes.run({ kind: 'remove_role', role });
    }
  };
  return (
    <S.RoleItem>
      <Switch
        label={roleLabel(role)}
        description={describedWith(role, note)}
        checked={held}
        disabled={block !== null}
        aria-disabled={changes.pending !== null || undefined}
        onChange={toggle}
      />
      <ActionMessage changes={changes} place={`role:${role}`} />
    </S.RoleItem>
  );
}

interface GiveDialogProps {
  person: Person;
  /** The role being asked about; kept while the dialog closes so its words do not change. */
  role: Role | null;
  open: boolean;
  changes: PersonChanges;
  onClose: () => void;
}

/** Giving a role widens what a person may do, so it is confirmed. Removing one is not. */
function GiveDialog({ person, role, open, changes, onClose }: GiveDialogProps): JSX.Element | null {
  if (role === null) {
    return null;
  }
  const give = async (): Promise<void> => {
    await changes.run({ kind: 'give_role', role });
    onClose();
  };
  return (
    <ConfirmDialog
      open={open}
      title={`Give ${nameOf({ name: person.displayName, email: person.email })} the ${roleLabel(role)} role?`}
      message={andTheirInvite(giveRoleMessage(role), person)}
      confirmLabel="Give role"
      loading={changes.pending !== null}
      onClose={onClose}
      onConfirm={() => void give()}
    />
  );
}

/** Whether the last change was about this role: its answer is said on the role's own row. */
function isAnswered({ outcome }: PersonChanges, role: Role): boolean {
  const action = outcome?.action;
  return (action?.kind === 'give_role' || action?.kind === 'remove_role') && action.role === role;
}

interface ManagedRolesProps {
  person: Person;
  viewer: Viewer;
  changes: PersonChanges;
}

/** A switch for each role. Every change is made at once, with its answer under the switch. */
function ManagedRoles({ person, viewer, changes }: ManagedRolesProps): JSX.Element {
  const [asked, setAsked] = useState<{ role: Role | null; open: boolean }>({
    role: null,
    open: false,
  });
  const roles = rolesShown(
    (role) => sourcesOf(person, role).length > 0 || isAnswered(changes, role),
  );
  return (
    <>
      <S.RoleList aria-label="Roles">
        {roles.map((role) => (
          <RoleRow
            key={role}
            person={person}
            viewer={viewer}
            role={role}
            changes={changes}
            onGive={(wanted) => setAsked({ role: wanted, open: true })}
          />
        ))}
        {unknownRoles(person).map((role) => (
          <HeldRole key={role} person={person} role={role} />
        ))}
      </S.RoleList>
      <GiveDialog
        person={person}
        role={asked.role}
        open={asked.open}
        changes={changes}
        onClose={() => setAsked((current) => ({ ...current, open: false }))}
      />
    </>
  );
}

interface RolesDialogProps extends ManagedRolesProps {
  open: boolean;
  onClose: () => void;
}

/** The person's organization-wide roles, for a viewer who may change them. */
export function RolesDialog({ open, onClose, ...roles }: RolesDialogProps): JSX.Element {
  const { displayName: name, email } = roles.person;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Roles of ${nameOf({ name, email })}`}
      description={DESCRIPTION}
      actions={<Button onClick={onClose}>Done</Button>}
    >
      <ManagedRoles {...roles} />
      <ActionLink href={ROLES_PATH}>
        {OVER_TEAMS}
        <ArrowRightIcon />
      </ActionLink>
    </Dialog>
  );
}
