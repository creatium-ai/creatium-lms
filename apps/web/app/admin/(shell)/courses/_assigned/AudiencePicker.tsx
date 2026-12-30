'use client';

import { RemoteSearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Audience } from '../_actions/assign';
import { ASSIGN_COPY as C } from './assign-copy';
import { useAudiencePages } from './useAudiencePages';

export interface AudiencePickerProps {
  teamsOnly?: boolean;
  picked: Audience | null;
  disabled: boolean;
  onPick: (audience: Audience) => void;
}

/** Find one group, division or team by part of its name. */
export function AudiencePicker({
  picked,
  disabled,
  onPick,
  teamsOnly,
}: AudiencePickerProps): JSX.Element {
  const search = useAudiencePages({ groups: !teamsOnly });
  return (
    <RemoteSearchSelect
      label={teamsOnly ? 'Team' : C.field}
      hint={C.hint}
      placeholder={teamsOnly ? 'Choose a team' : C.choose}
      searchLabel={teamsOnly ? 'Search teams' : C.search}
      value={picked?.id ?? null}
      valueLabel={picked?.name}
      disabled={disabled}
      loadPage={search.loadPage}
      errorText={() => (teamsOnly ? 'Could not search teams. Try again.' : C.searchFailed)}
      onChange={(id) => {
        const audience = search.found(id);
        if (audience) {
          onPick(audience);
        }
      }}
    />
  );
}
