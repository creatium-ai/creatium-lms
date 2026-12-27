'use client';

import type { MySignIn } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import type { ListProblem } from '../../../_list/problem';
import { AccountProblem, AccountScreen, type AccountScreenProps } from './AccountScreen';

interface AccountReadProps extends Omit<AccountScreenProps, 'initial'> {
  /** How the person signs in, or why that could not be read. */
  read: MySignIn | ListProblem;
}

/**
 * The page is read again after a change. When the sign-in server cannot be asked by then, the
 * screen stays as the change left it: a saved password must not look like one that was not.
 */
export function AccountRead({ read, ...screen }: AccountReadProps): JSX.Element {
  const [last, setLast] = useState<MySignIn | null>(null);
  if (!('kind' in read)) {
    if (read !== last) {
      setLast(read);
    }
    return <AccountScreen {...screen} initial={read} />;
  }
  return last !== null && read.kind === 'unavailable' ? (
    <AccountScreen {...screen} initial={last} />
  ) : (
    <AccountProblem entry={screen.entry} problem={read} />
  );
}
