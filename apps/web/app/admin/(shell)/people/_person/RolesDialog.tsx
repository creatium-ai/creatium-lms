'use client';

import type { Person, Role } from '@open-lms/contracts';
import { ArrowRightIcon, Button, Dialog, Notice, Switch } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { nameOf } from '../_copy/people';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import { ROLE_BLOCK_COPY } from '../_copy/reasons';
import { describeRole, roleLabel, rolesShown, sourcesNote } from '../_copy/roles';
import { ActionLink } from '../../../_ui/parts';
import { unitManagersHref } from '../../roles/_state/address';
import { ActionMessage, Reload } from './ActionMessage';
import { HeldRole, sourcesOf, unknownRoles } from './HeldRole';
import { RoleQuestion, type RoleChange } from './RoleQuestion';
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
  onAsk: (change: RoleChange) => void;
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

function removalOf(person: Person, role: Role): RoleChange {
  if (role === SHOWN_ADMIN) {
    return {
      kind: 'remove_role',
      role,
      mode: 'reviewed',
      adminGrantReview: person.adminGrantReview,
    };
  }
  const grant = person.roles.find((held) => held.role === role)?.manualGrant;
  return { kind: 'remove_role', role, mode: 'reviewed', ...(grant === undefined ? {} : { grant }) };
}

function adminReviewState(
  role: Role,
  held: boolean,
  person: Person,
  changes: PersonChanges,
): 'ready' | 'missing' | 'reload' {
  if (role !== SHOWN_ADMIN || !held) {
    return 'ready';
  }
  const result = changes.outcome?.result;
  if (result?.kind === 'refused' && result.reason === 'admin_review_needed') {
    return 'reload';
  }
  return person.adminGrantReview === undefined ? 'missing' : 'ready';
}

function RoleRow({ person, viewer, role, changes, onAsk }: RoleRowProps): JSX.Element {
  const held = sourcesOf(person, role).length > 0;
  const block = roleBlocked(viewer, person, role);
  const note = noteFor(person, role, block);
  const review = adminReviewState(role, held, person, changes);
  const disabled = block !== null || review !== 'ready';
  const toggle = (on: boolean): void => {
    // Still focusable while another change is on its way, so the keyboard does not lose its place.
    if (changes.pending === null && !disabled) {
      onAsk(on ? { kind: 'give_role', role } : removalOf(person, role));
    }
  };
  return (
    <S.RoleItem>
      <Switch
        label={roleLabel(role)}
        description={describedWith(role, note)}
        checked={held}
        disabled={disabled}
        aria-disabled={changes.pending !== null || undefined}
        onChange={toggle}
      />
      {review === 'missing' && block === null ? (
        <Notice tone="warning" action={<Reload />}>
          Admin removal is unavailable until the grants can be reviewed.
        </Notice>
      ) : null}
      <ActionMessage changes={changes} place={`role:${role}`} />
    </S.RoleItem>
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

/** A switch for each role. Every change is asked about, with its answer under the switch. */
function ManagedRoles({ person, viewer, changes }: ManagedRolesProps): JSX.Element {
  const [asked, setAsked] = useState<{ person: Person; change: RoleChange; open: boolean } | null>(
    null,
  );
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
            onAsk={(change) => setAsked({ person, change, open: true })}
          />
        ))}
        {unknownRoles(person).map((role) => (
          <HeldRole key={role} person={person} role={role} />
        ))}
      </S.RoleList>
      <RoleQuestion
        person={asked?.person ?? person}
        change={asked?.change ?? null}
        open={asked?.open === true && asked.person.id === person.id}
        changes={changes}
        onClose={() => setAsked((current) => current && { ...current, open: false })}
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
      <ActionLink href={unitManagersHref(null)}>
        {OVER_TEAMS}
        <ArrowRightIcon />
      </ActionLink>
    </Dialog>
  );
}
