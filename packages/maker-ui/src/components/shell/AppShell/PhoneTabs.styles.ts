import { styled } from '@mui/material/styles';
import type { CSSObject, Theme } from '@mui/material/styles';
import { resetButton } from '../../internal';
import { skin } from '../../internal/skin';
import { navRowStyles } from './NavLink.styles';

/** The room the page leaves at its end, so the bar never covers its last line. */
export const PHONE_TABS_ROOM = 92;

const tab = (theme: Theme): CSSObject => ({
  flexDirection: 'column',
  gap: 2,
  minWidth: 0,
  minHeight: 50,
  padding: '4px 2px',
  fontSize: theme.maker.additive.shell.railLabel.fontSize,
  lineHeight: theme.maker.additive.shell.railLabel.lineHeight,
  textAlign: 'center',
  '& > :first-of-type': { width: 36, height: 26, background: 'transparent', boxShadow: 'none' },
  '&& > :first-of-type': { width: 40, height: 26 },
  '&& > :nth-of-type(2)': { flex: 'none', maxWidth: '100%' },
});

export const TabsNav = styled('nav')(({ theme }) => {
  const { rail, additive } = theme.maker;
  return {
    position: 'fixed',
    zIndex: theme.zIndex.appBar,
    left: 16,
    right: 16,
    bottom: 'max(14px, env(safe-area-inset-bottom))',
    display: 'grid',
    gridAutoFlow: 'column',
    gridAutoColumns: 'minmax(0, 1fr)',
    gap: 2,
    padding: 6,
    borderRadius: 24,
    background: rail.bg,
    color: additive.shell.onRail,
    '&& > *': tab(theme),
  };
}, skin('phoneTabs'));

export const MoreTab = styled('button')(
  resetButton,
  navRowStyles,
  ({ theme }) => ({ ...tab(theme), width: '100%' }),
  skin('phoneTab'),
);
