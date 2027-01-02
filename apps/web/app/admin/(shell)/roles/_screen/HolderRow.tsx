'use client';

import { NO_ROLE, type ListedPerson, type Person, type Role } from '@open-lms/contracts';
import type { JSX } from 'react';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import { nameOf } from '../../people/_copy/people';
import { doneCopy } from '../../people/_copy/reasons';
import { sourcesNote } from '../../people/_copy/roles';
import { takeRoleQuestion } from '../../people/_copy/take-role';
import { ActionMessage } from '../../people/_person/ActionMessage';
import type { PersonAction, Viewer } from '../../people/_person/rules';
import { usePersonChanges } from '../../people/_person/usePersonChanges';
import { BLOCK_COPY, goneCopy, removeLabel } from '../_copy/screen';
import { removeBlocked, type HolderBlock } from '../_rules/holders';
import type { RoleChoice } from '../_state/address';
import { AdminRemoveButton } from './AdminRemoveButton';
import { ManagerOf } from './ManagerOf';
import { RemoveButton } from './RemoveButton';
import * as S from './styles';
import { WhoLine } from './WhoLine';

const sourcesOf = (person: Person, role: Role): readonly string[] =>
  person.roles.find((held) => held.role === role)?.sources ?? [];

/** Why there is no Remove, or what else gives the role. */
function noteFor(person: Person, role: Role, block: HolderBlock | null): string | null {
  // Where a synced role came from says more than that it is not given by hand.
  return block === null || block === 'not_by_hand'
    ? sourcesNote(sourcesOf(person, role))
    : BLOCK_COPY[block];
}

export interface HolderRowProps {
  person: ListedPerson;
  role: RoleChoice;
  /** The page of the list this row is on. */
  after: string | null;
  viewer: Viewer;
  /** Said by the list, since this row leaves the page once the role or the person is gone. */
  onDone: (message: string) => void;
}

interface HeldProps extends Pick<HolderRowProps, 'person' | 'viewer' | 'onDone'> {
  role: Role;
}

/** The role over everything: who has it, where it came from, and Remove. */
function HeldOverall({ person, role, viewer, onDone }: HeldProps): JSX.Element {
  const changes = usePersonChanges(person);
  const name = nameOf({ name: person.displayName, email: person.email });
  const block = removeBlocked(viewer, person, role);
  const note = noteFor(person, role, block);
  const remove = async (action: PersonAction): Promise<void> => {
    const result = await changes.run(action);
    if (result?.kind === 'done') {
      onDone(doneCopy(action, result.person));
    } else if (result?.kind === 'gone') {
      onDone(goneCopy(name));
    }
  };
  return (
    <>
      <S.HolderTop>
        <WhoLine person={person} />
        {block === null && (
          <HolderRemove
            {...{ role, person, viewer, remove }}
            label={removeLabel(role, name)}
            loading={changes.pending !== null}
            blocked={
              changes.outcome?.result.kind === 'refused' &&
              changes.outcome.result.reason === 'admin_review_needed'
            }
          />
        )}
      </S.HolderTop>
      {note ? <S.Small>{note}</S.Small> : null}
      {changes.outcome?.result.kind === 'done' ? null : (
        <ActionMessage changes={changes} place={`role:${role}`} />
      )}
    </>
  );
}

/**
 * One person in the list. Remove is for the role over everything: nobody is given "no role", and a
 * manager of one team is removed where that team is.
 */
export function HolderRow({ role, after, ...props }: HolderRowProps): JSX.Element {
  const { person } = props;
  const overall = person.roles.some((held) => held.role === role);
  const teams = person.unitRoles.find((held) => held.role === role);
  return (
    <S.Holder>
      {overall && role !== NO_ROLE ? (
        <HeldOverall role={role} {...props} />
      ) : (
        <WhoLine person={person} />
      )}
      {teams ? <ManagerOf teams={teams} also={overall} after={after} /> : null}
    </S.Holder>
  );
}

interface HolderRemoveProps extends Pick<HeldProps, 'role' | 'person' | 'viewer'> {
  label: string;
  loading: boolean;
  blocked: boolean;
  remove: (action: PersonAction) => Promise<void>;
}

function HolderRemove({ role, person, viewer, blocked, remove, ...control }: HolderRemoveProps) {
  const question = takeRoleQuestion(person, role);
  if (role === SHOWN_ADMIN) {
    return (
      <AdminRemoveButton
        key={JSON.stringify([person.id, viewer.id, [...viewer.permissions].sort()])}
        {...control}
        targetId={person.id}
        viewerId={viewer.id}
        disabled={blocked}
        question={question}
        remove={remove}
      />
    );
  }
  const grant = person.roles.find((held) => held.role === role)?.manualGrant;
  return (
    <RemoveButton
      {...control}
      question={question}
      onRemove={() => remove({ kind: 'remove_role', role, mode: 'reviewed', grant })}
    />
  );
}
