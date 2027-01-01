'use client';

import type { BrandLook } from '@open-lms/contracts';
import {
  AppShell,
  useShellLayout,
  type ShellNavGroup,
  type ShellNavMode,
} from '@open-lms/maker-ui';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { ACCOUNT_PATH, CONNECT_PATH } from '../_menu/settings-entries';
import { CoverLight } from '../../_brand/CoverLight';
import { hasCompanyLook } from '../../_brand/palette';
import { useShownLook } from '../../_brand/ShownLook';
import { AdminSearch, SearchTile } from '../_search/AdminSearch';
import { AccountMenu, type AccountMenuProps } from './AccountMenu';
import { AdminIcon } from './AdminIcon';
import { ADMIN_BAR_NAME } from './brand';
import { DrawerAccount } from './DrawerAccount';
import type { EntryBrand } from '../_entry/BrandName';
import { CornerBrand } from './CornerBrand';
import { closeDrawerAround, Lockup, MENU_LABELS } from './Lockup';
import { ShellLink } from './parts';
import { ShellMenuProvider } from './shell-menu';
import {
  activeKeyFor,
  isFullScreen,
  LAYOUT_COOKIE,
  MAIN_ID,
  rememberChoice,
  type ConnectWay,
  type ShellData,
  type ShellGroup,
} from './shell-model';
import makerGround from './maker-ground.webp';

/** The places a phone keeps along its bottom edge; the rest are behind "More". */
const PHONE_TABS = { keys: ['overview', 'courses', 'people'], more: 'More' };
/** Opened from the person's picture, so they light nothing in the menu. */
const FROM_PICTURE = [
  { key: 'account', label: 'Your account', path: ACCOUNT_PATH },
  { key: 'connect', label: 'Claude and ChatGPT', path: CONNECT_PATH },
];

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

/** A phone has the search beside the picture; the rail has it under the logo. */
const Account = (props: AccountMenuProps): JSX.Element => (
  <>
    <SearchTile place="phone" />
    <AccountMenu {...props} />
  </>
);

function Frame(props: AdminShellProps): JSX.Element {
  const { data, logo = null, brand = null, connect, children } = props;
  const look = useShownLook(props.look ?? null);
  const pathname = usePathname();
  const navMode = useNavMode(data.initialLayout);
  const fillsScreen = isFullScreen(pathname);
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
      account={<Account person={person} signOutPath={signOutPath} connect={connect} />}
      accountPlacement="rail"
      drawerAccount={
        <DrawerAccount person={person} signOutPath={signOutPath} onLeave={closeDrawerAround} />
      }
      navMode={navMode}
      phoneTabs={PHONE_TABS}
      chrome={fillsScreen ? 'none' : 'all'}
      mainId={MAIN_ID}
      {...groundProps(props.background ?? null)}
      data-company-look={companyLook(look)}
      labels={{ nav: 'Admin', ...MENU_LABELS }}
    >
      <CoverLight look={look} />
      <ShellEffects pathname={pathname} />
      {fillsScreen && brand ? <CornerBrand logo={logo} brand={brand} /> : null}
      <ShellMenuProvider groups={data.groups}>{children}</ShellMenuProvider>
    </AppShell>
  );
}

/** The admin frame: the rail, the signed-in person at its foot, the page, and the search over it. */
export const AdminShell = (props: AdminShellProps): JSX.Element => (
  <AdminSearch menu={props.data.groups}>
    <Frame {...props} />
  </AdminSearch>
);
