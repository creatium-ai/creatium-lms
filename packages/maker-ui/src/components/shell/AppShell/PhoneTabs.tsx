import type { JSX } from 'react';
import { MenuIcon } from '../../../icons';
import type { AppShellProps, ShellNavItem } from './AppShell.types';
import { NavLink } from './NavLink';
import { LinkLabel, LinkTile } from './NavLink.styles';
import { MoreTab, TabsNav } from './PhoneTabs.styles';
import { isNavSection } from './shellModel';
import type { SideNavProps } from './SideNav';
import type { MenuButtonProps } from './Topbar';

export interface PhoneTabsProps {
  tabs: NonNullable<AppShellProps['phoneTabs']>;
  nav: Omit<SideNavProps, 'layout'>;
  menu: MenuButtonProps;
}

/** The places people open most, along the bottom of a phone; the last tab opens the whole menu. */
export function PhoneTabs({ tabs, nav, menu }: PhoneTabsProps): JSX.Element {
  const all = nav.groups
    .flatMap((group) => [...group.items])
    .filter((entry): entry is ShellNavItem => !isNavSection(entry));
  const shown = all.filter((item) => tabs.keys.includes(item.key));
  const inMenu = !shown.some((item) => item.key === nav.activeKey);
  return (
    <TabsNav aria-label={`${nav.label}, main places`} data-phone-tabs="">
      {shown.map((item) => (
        <NavLink
          key={item.key}
          item={item}
          active={item.key === nav.activeKey}
          linkComponent={nav.linkComponent}
        />
      ))}
      <MoreTab
        ref={menu.buttonRef}
        type="button"
        aria-label={`${tabs.more}. ${menu.label}`}
        aria-expanded={menu.expanded}
        aria-controls={menu.expanded ? menu.controls : undefined}
        data-here={inMenu || undefined}
        onClick={menu.onOpen}
      >
        <LinkTile aria-hidden="true">
          <MenuIcon size={18} />
        </LinkTile>
        <LinkLabel>{tabs.more}</LinkLabel>
      </MoreTab>
    </TabsNav>
  );
}
