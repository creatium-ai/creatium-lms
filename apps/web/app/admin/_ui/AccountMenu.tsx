'use client';

import {
  ArrowRightIcon,
  BookIcon,
  Menu,
  PlayIcon,
  ShellAccount,
  ShellAccountButton,
  touchTarget,
  useShellLayout,
  type MenuEntry,
} from '@open-lms/maker-ui';
import { styled } from '@mui/material/styles';
import { useRouter } from 'next/navigation';
import { useRef, type JSX } from 'react';
import { LEARNER_HOME } from '../../(learner)/_ui/routes';
import { MY_LMS_PATH, MY_LMS_TITLE } from '../../_lms/paths';
import type { ShellPerson } from './shell-model';

const AVATAR = 36;
const AccountButton = styled(ShellAccountButton)(touchTarget(AVATAR));

export interface AccountMenuProps {
  person: ShellPerson;
  /** Where sign-out lives; null leaves "Sign out" off the menu. */
  signOutPath: string | null;
}

interface Handlers {
  openLearning: () => void;
  openMyLms: () => void;
  signOut: (() => void) | null;
}

function accountItems(
  person: ShellPerson,
  { openLearning, openMyLms, signOut }: Handlers,
): MenuEntry[] {
  const items: MenuEntry[] = [];
  if (person.roles.length > 0) {
    items.push(
      { kind: 'label', id: 'roles', label: `Roles: ${person.roles.join(', ')}` },
      { kind: 'divider', id: 'after-roles' },
    );
  }
  items.push({ id: 'learning', label: 'My learning', icon: <PlayIcon />, onSelect: openLearning });
  if (person.manyLms) {
    items.push({ id: 'lms', label: MY_LMS_TITLE, icon: <BookIcon />, onSelect: openMyLms });
  }
  if (signOut) {
    items.push(
      { kind: 'divider', id: 'before-sign-out' },
      { id: 'sign-out', label: 'Sign out', icon: <ArrowRightIcon />, onSelect: signOut },
    );
  }
  return items;
}

/** The signed-in person in the top bar: their name and roles, the way to learning, sign out. */
export function AccountMenu({ person, signOutPath }: AccountMenuProps): JSX.Element {
  const router = useRouter();
  const signOutForm = useRef<HTMLFormElement>(null);
  // At the rail's foot the menu opens beside the rail; in the phone bar it drops down.
  const placement = useShellLayout() === 'phone' ? 'bottom-end' : 'right-end';
  const items = accountItems(person, {
    openLearning: () => router.push(LEARNER_HOME),
    openMyLms: () => router.push(MY_LMS_PATH),
    signOut: signOutPath === null ? null : () => signOutForm.current?.requestSubmit(),
  });
  return (
    <>
      <Menu
        label="Account"
        items={items}
        placement={placement}
        header={{ title: person.name, caption: person.email }}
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
