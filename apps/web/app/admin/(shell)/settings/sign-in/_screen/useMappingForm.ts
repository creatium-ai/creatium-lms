'use client';

import { NewGroupRoleMappingBody, type Role } from '@open-lms/contracts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { addMappingAction, changeMappingRoleAction } from '../_actions/actions';
import type { AddResult, ChangeResult, MappingField } from '../_actions/mappings';
import { DONE, FIELDS } from '../_copy/mappings';
import { reasonText } from '../_copy/reasons';
import type { MappingRow } from '../_state/load';
import { movedOf, type Changes, type Said } from './useChanges';

type Errors = Partial<Record<MappingField, string>>;

interface FormState {
  errors: Errors;
  /** A problem that is not about one field. */
  problem: string | null;
}
const CLEAN: FormState = { errors: {}, problem: null };

export interface MappingForm extends FormState {
  groupPath: string;
  role: Role | null;
  /** The fields' ids, so the first one that is wrong can take the focus. */
  ids: Record<MappingField, string>;
  setGroupPath: (value: string) => void;
  setRole: (value: Role) => void;
  submit: (event: FormEvent) => void;
}

export interface MappingFormOptions {
  /** The mapping whose role is changed; null to add one. */
  row: MappingRow | null;
  changes: Changes;
  onDone: () => void;
}

const errorsFor = (fields: readonly string[]): Errors => ({
  ...(fields.includes('groupPath') ? { groupPath: FIELDS.groupPath.invalid } : {}),
  ...(fields.includes('role') ? { role: FIELDS.role.invalid } : {}),
});

/** What is wrong with a new mapping, by the rules the API uses. */
function check(groupPath: string, role: Role | null): Errors {
  const checked = NewGroupRoleMappingBody.safeParse({ groupPath, role });
  return checked.success ? {} : errorsFor(checked.error.issues.map(({ path }) => String(path[0])));
}

/** What the card says when the form is done, or what the form says when it stays open. */
function endOf(
  result: AddResult | ChangeResult,
  row: MappingRow | null,
): { said: Said } | { state: FormState } {
  if (result.kind === 'invalid') {
    return { state: { errors: errorsFor(result.fields), problem: null } };
  }
  if (result.kind !== 'refused') {
    return { said: { tone: 'done', text: DONE[result.kind] } };
  }
  return row && result.reason === 'moved'
    ? { said: movedOf(row.groupPath) }
    : { state: { errors: {}, problem: reasonText(result.reason, result.requestId) } };
}

function useFocusOnError(errors: Errors, ids: MappingForm['ids']): void {
  useEffect(() => {
    const first = (['groupPath', 'role'] as const).find((field) => errors[field] !== undefined);
    if (first !== undefined) {
      document.getElementById(ids[first])?.focus();
    }
  }, [errors, ids]);
}

/** The form that adds a mapping, or changes the role of one. */
export function useMappingForm({ row, changes, onDone }: MappingFormOptions): MappingForm {
  const base = useId();
  const [ids] = useState({ groupPath: `${base}-group`, role: `${base}-role` });
  const [groupPath, setGroupPath] = useState(row?.groupPath ?? '');
  const [role, setRole] = useState<Role | null>(row?.role ?? null);
  const [state, setState] = useState<FormState>(CLEAN);
  useFocusOnError(state.errors, ids);
  const show = (result: AddResult | ChangeResult | null): void => {
    if (result === null) {
      return;
    }
    const end = endOf(result, row);
    if ('said' in end) {
      changes.say(end.said);
      onDone();
      return;
    }
    setState(end.state);
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const errors = check(groupPath, role);
    if (role === null || Object.keys(errors).length > 0) {
      setState({ errors, problem: null });
      return;
    }
    if (row?.role === role) {
      onDone();
      return;
    }
    setState(CLEAN);
    const send = row
      ? () => changeMappingRoleAction(row.id, role, row.savedRole)
      : () => addMappingAction({ groupPath, role });
    void changes.run<AddResult | ChangeResult>(send).then(show);
  };
  return { groupPath, role, ids, ...state, setGroupPath, setRole, submit };
}
