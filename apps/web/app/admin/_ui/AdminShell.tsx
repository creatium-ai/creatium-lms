'use client';

import {
  AppShell,
  ShellLockup,
  useShellLayout,
  type ShellNavGroup,
  type ShellNavMode,
} from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type JSX, type MouseEvent, type ReactNode } from 'react';
import { CREAM } from '../../_brand/color';
import { ADMIN_HOME } from '../_menu/menu';
import { ACCOUNT_PATH } from '../_menu/settings-entries';
import { AccountMenu } from './AccountMenu';
import { AdminIcon } from './AdminIcon';
import { ADMIN_BAR_NAME } from './brand';
import { DrawerAccount } from './DrawerAccount';
import type { EntryBrand } from '../_entry/BrandName';
import { CornerBrand } from './CornerBrand';
import logoMark from './logo-mark.svg';
import { ShellLink } from './parts';
import { ShellMenuProvider } from './shell-menu';
import {
  activeKeyFor,
  LAYOUT_COOKIE,
  MAIN_ID,
  rememberChoice,
  type ShellData,
  type ShellGroup,
} from './shell-model';
import makerGround from './maker-ground.webp';

/**
 * A logo of any shape. It fills the mark's tile with a light ground, as it has on every other page:
 * the menu is in the company's own color, and so are many logos.
 */
const OWN_LOGO = {
  boxSizing: 'border-box',
  width: 38,
  height: 38,
  padding: 4,
  objectFit: 'contain',
  borderRadius: 'inherit',
  background: CREAM,
} as const;
/** The places a phone keeps along its bottom edge; the rest are behind "More". */
const PHONE_TABS = { keys: ['overview', 'courses', 'people'], more: 'More' };
/** Opened from the person's picture, so it lights nothing in the menu. */
const ACCOUNT = { key: 'account', label: 'Your account', path: ACCOUNT_PATH };
/** Making a course fills the screen: its steps have their own way back and out. */
const FULL_SCREEN = /^\/admin\/courses\/(new|[^/]+\/(content|publish))$/;
const MENU_LABELS = { openMenu: 'Open menu', closeMenu: 'Close menu' };

// One group needs no heading: it would only repeat the menu's own name.
const toNavGroup = (group: ShellGroup, _index: number, all: readonly unknown[]): ShellNavGroup => ({
  key: group.key,
  label: all.length > 1 ? group.label : undefined,
  items: group.entries.map((entry) => ({
    key: entry.key,
    label: entry.label,
    href: entry.path,
    icon: <AdminIcon name={entry.icon} size={18} />,
  })),
});

/** After a page change, starts keyboard and screen-reader users at the new page's content. */
function useFocusMainOnNavigate(pathname: string): void {
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current !== pathname) {
      previous.current = pathname;
      document.getElementById(MAIN_ID)?.focus();
    }
  }, [pathname]);
}

function ShellEffects({ pathname }: { pathname: string }): null {
  const layout = useShellLayout();
  useFocusMainOnNavigate(pathname);
  useEffect(() => rememberChoice(LAYOUT_COOKIE, layout), [layout]);
  return null;
}

/**
 * The server cannot measure the browser, so the first paint uses the layout it was told
 * (remembered from the last visit); once mounted the shell follows the real width.
 */
function useNavMode(initial: ShellNavMode): ShellNavMode {
  const [mode, setMode] = useState<ShellNavMode>(initial);
  useEffect(() => setMode('compact'), []);
  return mode;
}

// The design system closes its phone drawer for menu links only; the logo sits in it too.
function closeDrawerAround(event: MouseEvent<HTMLElement>): void {
  event.currentTarget
    .closest('[role="dialog"]')
    ?.querySelector<HTMLButtonElement>(`button[aria-label="${MENU_LABELS.closeMenu}"]`)
    ?.click();
}

function Lockup({ logo }: Pick<AdminShellProps, 'logo'>): JSX.Element {
  return (
    <ShellLockup
      href={ADMIN_HOME}
      label="Admin home"
      word=""
      mark={
        logo === null ? (
          <img src={(logoMark as StaticImageData).src} alt="" />
        ) : (
          <img src={logo} alt="" style={OWN_LOGO} />
        )
      }
      linkComponent={ShellLink}
      onClick={closeDrawerAround}
    />
  );
}

export interface AdminShellProps {
  data: ShellData;
  /** The organisation's own logo; null shows the standard mark. */
  logo?: string | null;
  /** The install's name or logo, for a page that has no menu. */
  brand?: EntryBrand | null;
  children: ReactNode;
}

/** The admin frame: the rail, the signed-in person at its foot, and the page. */
export function AdminShell({
  data,
  logo = null,
  brand = null,
  children,
}: AdminShellProps): JSX.Element {
  const pathname = usePathname();
  const navMode = useNavMode(data.initialLayout);
  const isFullScreen = FULL_SCREEN.test(pathname);
  const { person, signOutPath } = data;
  const entries = [...data.groups.flatMap((group) => [...group.entries]), ACCOUNT];
  const activeKey = activeKeyFor(pathname, entries);
  const section = entries.find((entry) => entry.key === activeKey)?.label;
  return (
    <AppShell
      nav={data.groups.map(toNavGroup)}
      activeKey={activeKey}
      linkComponent={ShellLink}
      brand={<Lockup logo={logo} />}
      phoneTitle={section ?? ADMIN_BAR_NAME}
      account={<AccountMenu person={person} signOutPath={signOutPath} />}
      accountPlacement="rail"
      drawerAccount={
        <DrawerAccount person={person} signOutPath={signOutPath} onLeave={closeDrawerAround} />
      }
      navMode={navMode}
      phoneTabs={PHONE_TABS}
      chrome={isFullScreen ? 'none' : 'all'}
      mainId={MAIN_ID}
      ground={makerGround.src}
      labels={{ nav: 'Admin', ...MENU_LABELS }}
    >
      <ShellEffects pathname={pathname} />
      {isFullScreen && brand ? <CornerBrand logo={logo} brand={brand} /> : null}
      <ShellMenuProvider groups={data.groups}>{children}</ShellMenuProvider>
    </AppShell>
  );
}
