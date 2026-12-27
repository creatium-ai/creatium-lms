'use client';

import type { JSX } from 'react';
import { Account, Self } from '../_shared/account-context';
import { Shell, type PaperShellProps } from './Shell';

/** The Paper frame, with the account in reach of its menu and Settings. */
export function Frame({ account = null, ...shell }: PaperShellProps): JSX.Element {
  return (
    <Account value={account}>
      <Self value={shell.person}>
        <Shell {...shell} />
      </Self>
    </Account>
  );
}
