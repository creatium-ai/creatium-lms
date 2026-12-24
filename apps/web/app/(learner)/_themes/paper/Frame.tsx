'use client';

import type { JSX } from 'react';
import type { ShellProps } from '../types';
import { Account, Self } from '../_shared/account-context';
import { Shell } from './Shell';

/** The Paper frame, with the account in reach of its menu and Settings. */
export function Frame({ account = null, ...shell }: ShellProps): JSX.Element {
  return (
    <Account value={account}>
      <Self value={shell.person}>
        <Shell {...shell} />
      </Self>
    </Account>
  );
}
