'use client';

import type { Person, Role } from '@open-lms/contracts';
import { ConfirmDialog, type ConfirmTone } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { nameOf } from '../_copy/people';
import { andTheirInvite, giveRoleMessage, roleLabel } from '../_copy/roles';
import { takeRoleQuestion, type TakeQuestion } from '../_copy/take-role';
import type { PersonAction } from './rules';
import type { PersonChanges } from './usePersonChanges';

export type RoleChange = Extract<PersonAction, { role: Role }>;

const giveRoleQuestion = (person: Person, role: Role): TakeQuestion => ({
  title: `Give ${nameOf({ name: person.displayName, email: person.email })} the ${roleLabel(role)} role?`,
  message: andTheirInvite(giveRoleMessage(role), person),
  confirm: 'Give role',
});

type Asking = (person: Person, role: Role) => TakeQuestion;
const QUESTIONS: Readonly<Record<RoleChange['kind'], readonly [Asking, ConfirmTone]>> = {
  give_role: [giveRoleQuestion, 'default'],
  remove_role: [takeRoleQuestion, 'danger'],
};

export interface RoleQuestionProps {
  person: Person;
  /** The change being asked about; kept while the dialog closes so its words do not change. */
  change: RoleChange | null;
  open: boolean;
  changes: PersonChanges;
  onClose: () => void;
}

/** A role widens what a person may do, and without it they may be locked out, so both are asked. */
export function RoleQuestion(props: RoleQuestionProps): JSX.Element | null {
  const { person, change, open, changes, onClose } = props;
  if (change === null) {
    return null;
  }
  const [ask, tone] = QUESTIONS[change.kind];
  const { title, message, confirm } = ask(person, change.role);
  const send = async (): Promise<void> => {
    await changes.run(change);
    onClose();
  };
  return (
    <ConfirmDialog
      open={open}
      tone={tone}
      title={title}
      message={message}
      confirmLabel={confirm}
      loading={changes.pending !== null}
      onClose={onClose}
      onConfirm={() => void send()}
    />
  );
}
