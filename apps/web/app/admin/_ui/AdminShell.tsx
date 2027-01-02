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
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { ADMIN_HOME } from '../_menu/menu';
import { ACCOUNT_PATH, CONNECT_PATH } from '../_menu/settings-entries';
import { CoverLight } from '../../_brand/CoverLight';
import { hasCompanyLook } from '../../_brand/palette';
import { useShownLook } from '../../_brand/ShownLook';
import { useIsOnLight } from '../../_brand/logo-ground';
import { useLoadedIcon, useSquareMark } from '../../_brand/tab-logo';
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

function Lockup({ logo = null, icon = null }: Pick<AdminShellProps, 'logo' | 'icon'>): JSX.Element {
  const loaded = useLoadedIcon(icon);
  const own = useSquareMark(logo, loaded.icon);
  const isOnLight = useIsOnLight(own);
  return (
    <ShellLockup
      href={ADMIN_HOME}
      label="Admin home"
      word=""
      isOnLight={isOnLight}
      mark={
        own === null ? (
          <img src={(logoMark as StaticImageData).src} alt="" />
        ) : (
          // An element of its own: the browser keeps the last picture where the next does not load.
          <img
            key={`${loaded.times} ${own}`}
            src={own}
            alt=""
            ref={own === icon ? loaded.place : undefined}
            style={OWN_LOGO}
            onError={own === icon ? loaded.miss : undefined}
          />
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
  /** Its tab icon. It stands in the small square of the menu, before the logo. */
  icon?: string | null;
  /** Its own picture behind the page, the one its learners see; null keeps the faint sketch. */
  background?: string | null;
  look?: BrandLook | null;
  /** The install's name or logo, for a page that has no menu. */
  brand?: EntryBrand | null;
  /** The way to connect an assistant, once it is known. */
  connect?: Promise<ConnectWay | null>;
  children: ReactNode;
}

/** Marks the page for a company with colors of its own. */
const companyLook = (look: AdminShellProps['look']): true | undefined =>
  hasCompanyLook(look ?? null) || undefined;

/** A photo fills the window once; the sketch is drawn to its own size. */
const groundProps = (own: string | null) =>
  own === null
    ? { ground: makerGround.src }
    : {
        ground: own,
        style: { '--maker-ground-size': 'cover' } as CSSProperties,
        'data-picture': 'own',
      };

/** The admin frame: the rail, the signed-in person at its foot, and the page. */
export function AdminShell(props: AdminShellProps): JSX.Element {
  const { data, logo = null, brand = null, connect, children } = props;
  const look = useShownLook(props.look ?? null);
  const pathname = usePathname();
  const navMode = useNavMode(data.initialLayout);
  const isFullScreen = FULL_SCREEN.test(pathname);
  const { person, signOutPath } = data;
  const entries = [...data.groups.flatMap((group) => [...group.entries]), ...FROM_PICTURE];
  const activeKey = activeKeyFor(pathname, entries);
  const section = entries.find((entry) => entry.key === activeKey)?.label;
  return (
    <AppShell
      nav={data.groups.map(toNavGroup)}
      activeKey={activeKey}
      linkComponent={ShellLink}
      brand={<Lockup logo={logo} icon={props.icon} />}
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
      {...groundProps(props.background ?? null)}
      data-company-look={companyLook(look)}
      labels={{ nav: 'Admin', ...MENU_LABELS }}
    >
      <CoverLight look={look} />
      <ShellEffects pathname={pathname} />
      {isFullScreen && brand ? <CornerBrand logo={logo} brand={brand} /> : null}
      <ShellMenuProvider groups={data.groups}>{children}</ShellMenuProvider>
    </AppShell>
  );
}
