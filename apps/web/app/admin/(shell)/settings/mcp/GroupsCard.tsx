'use client';

import type { JSX } from 'react';
import { ToolGroups } from '../../../../_mcp/ToolGroups';
import type { Preferences } from './preferences';
import { Toggle } from './Toggle';

/** What assistants can do, with a switch for each group. Nothing for an API that has no groups. */
export function GroupsCard(state: Preferences): JSX.Element | null {
  const { groups = [] } = state.current;
  return groups.length > 0 ? (
    <ToolGroups
      view="company"
      groups={groups}
      control={({ id }) => <Toggle state={state} of={id} />}
    />
  ) : null;
}
