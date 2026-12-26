'use client';

import type { BrandLook } from '@open-lms/contracts';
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
import { ADMIN_HOME } from '../_menu/menu';
import { ACCOUNT_PATH, CONNECT_PATH } from '../_menu/settings-entries';
import { CoverLight } from '../../_brand/CoverLight';
import { hasCompanyLook } from '../../_brand/palette';
import { useIsOnLight } from '../../_brand/logo-ground';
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
  type ConnectWay,
  type ShellData,
  type ShellGroup,
} from './shell-model';
import { useWay } from './use-way';
import makerGround from './maker-ground.webp';

/** A logo of any shape, inside the mark's tile. */
const OWN_LOGO = { width: 32, height: 32, objectFit: 'contain' } as const;
/** The places a phone keeps along its bottom edge; the rest are behind "More". */
const PHONE_TABS = { keys: ['overview', 'courses', 'people'], more: 'More' };
/** Opened from the person's picture, so they light nothing in the menu. */
const FROM_PICTURE = [
  { key: 'account', label: 'Your account', path: ACCOUNT_PATH },
  { key: 'connect', label: 'Claude and ChatGPT', path: CONNECT_PATH },
];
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

function Lockup({ logo }: { logo: string | null }): JSX.Element {
  const isOnLight = useIsOnLight(logo);
  return (
    <ShellLockup
      href={ADMIN_HOME}
      label="Admin home"
      word=""
      isOnLight={isOnLight}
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
  look?: BrandLook | null;
  /** The same versioned picture as on learner pages. */
  background?: string | null;
  /** The install's name or logo, for a page that has no menu. */
  brand?: EntryBrand | null;
  /** The way to connect an assistant, once it is known. */
  connect?: Promise<ConnectWay | null>;
  children: ReactNode;
}

function shellGround({ look, background }: AdminShellProps) {
  if (!hasCompanyLook(look ?? null)) {
    return { ground: makerGround.src };
  }
  return {
    ground: background ?? makerGround.src,
    'data-company-look': true,
    'data-company-photo': background ? true : undefined,
  };
}

/** The admin frame: the rail, the signed-in person at its foot, and the page. */
export function AdminShell(props: AdminShellProps): JSX.Element {
  const { data, logo = null, brand = null, connect, children } = props;
  const pathname = usePathname();
  const navMode = useNavMode(data.initialLayout);
  const isFullScreen = FULL_SCREEN.test(pathname);
  const { person, signOutPath } = data;
  const entries = [...data.groups.flatMap((group) => [...group.entries]), ...FROM_PICTURE];
  const activeKey = activeKeyFor(pathname, entries);
  const way = useWay(connect);
  const found = entries.find((entry) => entry.key === activeKey)?.label;
  // Their own page is named after those that are on only.
  const section = activeKey === 'connect' && way ? way.names : found;
  return (
    <AppShell
      nav={data.groups.map(toNavGroup)}
      activeKey={activeKey}
      linkComponent={ShellLink}
      brand={<Lockup logo={logo} />}
      phoneTitle={section ?? ADMIN_BAR_NAME}
      account={<AccountMenu person={person} signOutPath={signOutPath} connect={connect} />}
      accountPlacement="rail"
      drawerAccount={
        <DrawerAccount person={person} signOutPath={signOutPath} onLeave={closeDrawerAround} />
      }
      navMode={navMode}
      phoneTabs={PHONE_TABS}
      chrome={isFullScreen ? 'none' : 'all'}
      mainId={MAIN_ID}
      {...shellGround(props)}
      labels={{ nav: 'Admin', ...MENU_LABELS }}
    >
      <CoverLight look={props.look ?? null} />
      <ShellEffects pathname={pathname} />
      {isFullScreen && brand ? <CornerBrand logo={logo} brand={brand} /> : null}
      <ShellMenuProvider groups={data.groups}>{children}</ShellMenuProvider>
    </AppShell>
  );
}
