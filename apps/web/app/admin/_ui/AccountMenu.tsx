'use client';

import {
  Menu,
  SearchIcon,
  ShellAccount,
  ShellAccountButton,
  touchTarget,
  useShellLayout,
  type MenuEntry,
} from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useEffect, useRef, useState, type JSX } from 'react';
import { ACCOUNT_PATH } from '../_menu/settings-entries';
import { useSearchLine } from '../_search/AdminSearch';
import { SEARCH_COPY } from '../_search/copy';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../_lms/paths';
import type { AdminIconName } from '../_menu/menu';
import { AdminIcon } from './AdminIcon';
import { ShellLink } from './parts';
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

const icon = (name: AdminIconName): JSX.Element => <AdminIcon name={name} size={18} />;

/** Links, so that a page with unsaved work asks before one of them is followed. */
function accountItems(
  person: ShellPerson,
  way: ConnectWay | null,
  signOut: (() => void) | null,
): MenuEntry[] {
  const items: MenuEntry[] = [
    { id: 'account', label: 'Your account', icon: icon('lock'), href: ACCOUNT_PATH },
    { id: 'learning', label: 'My learning', icon: icon('play'), href: LEARNER_HOME },
  ];
  if (person.manyLms) {
    items.push({ id: 'lms', label: MY_LMS_TITLE, icon: icon('bookOpen'), href: MY_LMS_PATH });
  }
  if (way) {
    items.push({ id: 'connect', label: way.label, icon: icon('sparkle'), href: way.path });
  }
  if (signOut) {
    items.push({ id: 'sign-out', label: 'Sign out', icon: icon('signOut'), onSelect: signOut });
  }
  return items;
}

/** The search, while a low window has no room for it under the logo. */
function useSearchItem(): MenuEntry[] {
  const line = useSearchLine();
  return line
    ? [
        {
          id: 'search',
          label: SEARCH_COPY.title,
          hint: line.keys,
          icon: <SearchIcon size={18} />,
          onSelect: line.open,
        },
      ]
    : [];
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
  const way = useWay(connect);
  const signOutForm = useRef<HTMLFormElement>(null);
  // At the rail's foot the menu opens beside the rail; in the phone bar it drops down.
  const isPhone = useShellLayout() === 'phone';
  const signOut = signOutPath === null ? null : () => signOutForm.current?.requestSubmit();
  const items = [...useSearchItem(), ...accountItems(person, way, signOut)];
  return (
    <>
      <Menu
        label="Account"
        items={items}
        linkComponent={ShellLink}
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
