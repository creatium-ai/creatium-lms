'use client';

import {
  Menu,
  ShellAccount,
  ShellAccountButton,
  touchTarget,
  useShellLayout,
  type MenuEntry,
} from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useRouter } from 'next/navigation';
import { useRef, type JSX } from 'react';
import { ACCOUNT_PATH } from '../_menu/settings-entries';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { AdminIcon } from './AdminIcon';
import type { ShellPerson } from './shell-model';

const AVATAR = 36;
/** From the picture, in the middle of the rail, to just past the rail's edge. */
const PAST_RAIL = 34;
const AccountButton = styled(ShellAccountButton)(touchTarget(AVATAR));

export interface AccountMenuProps {
  person: ShellPerson;
  /** Where sign-out lives; null leaves "Sign out" off the menu. */
  signOutPath: string | null;
}

interface Handlers {
  openAccount: () => void;
  openLearning: () => void;
  signOut: (() => void) | null;
}

function accountItems({ openAccount, openLearning, signOut }: Handlers): MenuEntry[] {
  const icon = (name: 'lock' | 'play' | 'signOut'): JSX.Element => (
    <AdminIcon name={name} size={18} />
  );
  const items: MenuEntry[] = [
    { id: 'account', label: 'Your account', icon: icon('lock'), onSelect: openAccount },
    { id: 'learning', label: 'My learning', icon: icon('play'), onSelect: openLearning },
  ];
  return signOut
    ? [...items, { id: 'sign-out', label: 'Sign out', icon: icon('signOut'), onSelect: signOut }]
    : items;
}

/** The signed-in person in the top bar: their name and roles, their account, the way to learning, sign out. */
export function AccountMenu({ person, signOutPath }: AccountMenuProps): JSX.Element {
  const router = useRouter();
  const signOutForm = useRef<HTMLFormElement>(null);
  // At the rail's foot the menu opens beside the rail; in the phone bar it drops down.
  const isPhone = useShellLayout() === 'phone';
  const items = accountItems({
    openAccount: () => router.push(ACCOUNT_PATH),
    openLearning: () => router.push(LEARNER_HOME),
    signOut: signOutPath === null ? null : () => signOutForm.current?.requestSubmit(),
  });
  return (
    <>
      <Menu
        label="Account"
        items={items}
        placement={isPhone ? 'bottom-end' : 'right-end'}
        distance={isPhone ? undefined : PAST_RAIL}
        header={{ title: person.name, caption: person.roles.join(', ') || person.email }}
        renderTrigger={(props): JSX.Element => (
          <AccountButton type="button" {...props}>
            <ShellAccount name={person.name} role={person.roles.join(', ') || undefined} compact />
          </AccountButton>
        )}
      />
      {signOutPath === null ? null : (
        <form ref={signOutForm} action={signOutPath} method="post" hidden />
      )}
    </>
  );
}
