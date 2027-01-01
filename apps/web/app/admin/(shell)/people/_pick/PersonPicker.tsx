'use client';

import type { Person } from '@open-lms/contracts';
import { RemoteSearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { nameOfPerson, usePeopleSearch } from './people-search';

const PICK_PERSON = 'Find a person';
const PICK_PERSON_HINT = 'Type part of a name or email.';
const PICK_FAILED = 'People could not be searched just now. Try again.';

export interface PersonPickerProps {
  label: string;
  picked: Person | null;
  onPick: (person: Person | null) => void;
  /** Team and job forms can stay open with a selected person while another search runs. */
  checkEligibility?: boolean;
  /** Why the person picked cannot be used: said at once, and read out with the field. */
  error?: string | null;
}

/** Find one person by part of a name or email. */
export function PersonPicker({
  label,
  picked,
  onPick,
  error,
  checkEligibility,
}: PersonPickerProps): JSX.Element {
  const search = usePeopleSearch((people) => {
    if (!checkEligibility || !picked) {
      return;
    }
    const current = people.find(({ id }) => id === picked.id);
    if (!current) {
      return;
    }
    const inactive = current.status === 'deactivated';
    if (inactive !== (picked.status === 'deactivated')) {
      // Show the form's existing block. On reactivation require a deliberate new pick.
      onPick(inactive ? current : null);
    }
  });
  return (
    <RemoteSearchSelect
      label={label}
      hint={PICK_PERSON_HINT}
      error={error ? <span role="alert">{error}</span> : undefined}
      placeholder={PICK_PERSON}
      searchLabel={PICK_PERSON}
      value={picked?.id ?? null}
      valueLabel={picked ? nameOfPerson(picked) : undefined}
      loadPage={search.loadPage}
      errorText={() => PICK_FAILED}
      onChange={(id) => onPick(search.found(id) ?? null)}
    />
  );
}
