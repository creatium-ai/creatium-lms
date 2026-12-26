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
import { useEffect, useRef, useState, type JSX } from 'react';
import { ACCOUNT_PATH } from '../_menu/settings-entries';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../_lms/paths';
import type { AdminIconName } from '../_menu/menu';
import { AdminIcon } from './AdminIcon';
import type { ConnectWay, ShellPerson } from './shell-model';

const AVATAR = 36;
/** From the picture, in the middle of the rail, to just past the rail's edge. */
const PAST_RAIL = 34;
const AccountButton = styled(ShellAccountButton)(touchTarget(AVATAR));

export interface AccountMenuProps {
  person: ShellPerson;
  /** Where sign-out lives; null leaves "Sign out" off the menu. */
  signOutPath: string | null;
  /** The way to connect an assistant, once it is known; null when there is none. */
  connect?: Promise<ConnectWay | null>;
}

interface Handlers {
  openAccount: () => void;
  openLearning: () => void;
  openMyLms: () => void;
  connect: { label: string; open: () => void } | null;
  signOut: (() => void) | null;
}

const icon = (name: AdminIconName): JSX.Element => <AdminIcon name={name} size={18} />;

function accountItems(person: ShellPerson, go: Handlers): MenuEntry[] {
  const items: MenuEntry[] = [
    { id: 'account', label: 'Your account', icon: icon('lock'), onSelect: go.openAccount },
    { id: 'learning', label: 'My learning', icon: icon('play'), onSelect: go.openLearning },
  ];
  if (person.manyLms) {
    items.push({ id: 'lms', label: MY_LMS_TITLE, icon: icon('bookOpen'), onSelect: go.openMyLms });
  }
  if (go.connect) {
    const { label, open } = go.connect;
    items.push({ id: 'connect', label, icon: icon('sparkle'), onSelect: open });
  }
  if (go.signOut) {
    items.push({ id: 'sign-out', label: 'Sign out', icon: icon('signOut'), onSelect: go.signOut });
  }
  return items;
}

/** The menu opens without it meanwhile: nobody waits for a line of it. */
function useWay(coming: Promise<ConnectWay | null> | undefined): ConnectWay | null {
  const [way, setWay] = useState<ConnectWay | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void coming?.then((known) => isCurrent && setWay(known));
    return () => {
      isCurrent = false;
    };
  }, [coming]);
  return way;
}

/** The signed-in person in the top bar: their name and roles, their account, the way to learning, sign out. */
export function AccountMenu({ person, signOutPath, connect }: AccountMenuProps): JSX.Element {
  const router = useRouter();
  const way = useWay(connect);
  const signOutForm = useRef<HTMLFormElement>(null);
  // At the rail's foot the menu opens beside the rail; in the phone bar it drops down.
  const isPhone = useShellLayout() === 'phone';
  const items = accountItems(person, {
    openAccount: () => router.push(ACCOUNT_PATH),
    openLearning: () => router.push(LEARNER_HOME),
    openMyLms: () => router.push(MY_LMS_PATH),
    connect: way && { label: way.label, open: () => router.push(way.path) },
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
