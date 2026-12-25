'use client';

import { ORG_UNIT_NAME_MAX, OrgUnitName } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { nameError } from '../_copy/changes';
import type { UnitChange } from './useUnitChange';

export interface NameInput {
  name: string;
  /** Checks the name by the contract's rule and shows what is wrong with it, at the field. */
  check: () => boolean;
  field: JSX.Element;
}

/**
 * The name field of a unit, checked when the change is sent. It is closed until the answer is in,
 * so a refusal is always about the name shown, and an edit takes the refusal away.
 */
export function useName(start: string, change: Pick<UnitChange, 'busy' | 'clear'>): NameInput {
  const [name, setName] = useState(start);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const check = (): boolean => {
    const ok = OrgUnitName.safeParse(name).success;
    setError(ok ? undefined : nameError(name));
    if (!ok) {
      input.current?.focus();
    }
    return ok;
  };
  const edit = (next: string): void => {
    setName(next);
    setError(undefined);
    change.clear();
  };
  const field = (
    <TextField
      ref={input}
      label="Name"
      placeholder="For example, Sales"
      value={name}
      maxLength={ORG_UNIT_NAME_MAX}
      error={error}
      readOnly={change.busy}
      onChange={(event) => edit(event.target.value)}
    />
  );
  return { name, check, field };
}
