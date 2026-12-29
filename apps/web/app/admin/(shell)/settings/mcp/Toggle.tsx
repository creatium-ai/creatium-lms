'use client';

import { Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { isOn, labelOf, type Preferences, type Switched } from './preferences';

interface ToggleProps {
  state: Preferences;
  of: Switched;
  /** Set for a switch that needs more than assistants being on. */
  blocked?: boolean;
  /** The line that says why it is blocked. */
  reasonId?: string;
}

/** Asks before it changes anything. Blocked, it names the line that says why. */
export function Toggle({
  state,
  of: key,
  blocked = key !== 'enabled' && !state.current.enabled,
  reasonId = state.reasonId,
}: ToggleProps): JSX.Element {
  const { current, busy, error, setAsked } = state;
  return (
    <Switch
      aria-label={labelOf(key, current)}
      aria-describedby={blocked ? reasonId : undefined}
      checked={current.enabled && !blocked && isOn(current, key)}
      disabled={busy || !!error || blocked}
      onChange={() => setAsked(key)}
    />
  );
}
