import { styled } from '@mui/material/styles';
import { ShellLockup } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import type { JSX, MouseEvent } from 'react';
import { useIsOnLight } from '../../_brand/logo-ground';
import { useLoadedIcon, useSquareMark } from '../../_brand/tab-logo';
import { ADMIN_HOME } from '../_menu/menu';
import { SearchTile } from '../_search/AdminSearch';
import logoMark from './logo-mark.svg';
import { ShellLink } from './parts';

export const MENU_LABELS = { openMenu: 'Open menu', closeMenu: 'Close menu' };
/** A logo of any shape, inside the mark's tile. */
const OWN_LOGO = { width: 32, height: 32, objectFit: 'contain' } as const;

const Corner = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.maker.space.xs,
}));

// The design system closes its phone drawer for menu links only; the logo sits in it too.
export function closeDrawerAround(event: MouseEvent<HTMLElement>): void {
  event.currentTarget
    .closest('[role="dialog"]')
    ?.querySelector<HTMLButtonElement>(`button[aria-label="${MENU_LABELS.closeMenu}"]`)
    ?.click();
}

export interface LockupProps {
  logo?: string | null;
  icon?: string | null;
}

/** The company's mark, which leads home, with the search under it in the rail. */
export function Lockup({ logo = null, icon = null }: LockupProps): JSX.Element {
  const loaded = useLoadedIcon(icon);
  const own = useSquareMark(logo, loaded.icon);
  const isOnLight = useIsOnLight(own);
  return (
    <Corner>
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
      <SearchTile place="rail" />
    </Corner>
  );
}
