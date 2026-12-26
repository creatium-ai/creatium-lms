'use client';

import { Switch } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { isOn, labelOf, type Preferences, type Switched } from './preferences';

interface ToggleProps {
  state: Preferences;
  of: Switched;
}

/** Asks before it changes anything. Blocked, it names the line that says why. */
export function Toggle({ state, of: key }: ToggleProps): JSX.Element {
  const { current, busy, error, setAsked, reasonId } = state;
  const blocked = key !== 'enabled' && !current.enabled;
  return (
    <Switch
      aria-label={labelOf(key)}
      aria-describedby={blocked ? reasonId : undefined}
      checked={current.enabled && isOn(current, key)}
      disabled={busy || !!error || blocked}
      onChange={() => setAsked(key)}
    />
  );
}
