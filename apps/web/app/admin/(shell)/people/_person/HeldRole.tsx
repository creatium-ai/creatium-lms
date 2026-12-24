'use client';

import { ROLES, type Person } from '@open-lms/contracts';
import type { JSX } from 'react';
import { describeRole, roleLabel, sourcesNote } from '../_copy/roles';
import * as S from './styles';

export const sourcesOf = (person: Person, role: string): readonly string[] =>
  person.roles.find((held) => held.role === role)?.sources ?? [];
export const unknownRoles = (person: Person): string[] =>
  person.roles.map((held) => held.role).filter((name) => !ROLES.some((role) => role === name));

/** A role the person holds, as text: for a viewer who may not change it, or a role this build does not know. */
export function HeldRole({ person, role }: { person: Person; role: string }): JSX.Element {
  const note = sourcesNote(sourcesOf(person, role));
  return (
    <S.RoleItem>
      <S.RoleName>{roleLabel(role)}</S.RoleName>
      <S.Small>{describeRole(role)}</S.Small>
      {note ? <S.Small>{note}</S.Small> : null}
    </S.RoleItem>
  );
}
