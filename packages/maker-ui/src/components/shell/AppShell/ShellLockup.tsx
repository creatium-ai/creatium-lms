import { styled } from '@mui/material/styles';
import type { ElementType, JSX, MouseEvent, ReactNode } from 'react';
import { focusRing, touchTarget } from '../../internal';
import { LOWEST } from './railRoom';

export interface ShellLockupProps {
  href: string;
  /** Accessible name of the link, "Admin, go to overview". */
  label: string;
  /** The product word under the mark, "Admin"; hidden in the phone bar. */
  word: string;
  /** The brand mark drawn in the framed tile, such as an `img` or icon. */
  mark: ReactNode;
  /** Puts the mark on a light tile, for one that is dark itself. Defaults to the menu's own tile. */
  isOnLight?: boolean;
  /** Element for the link, such as a router Link. Defaults to `a`. */
  linkComponent?: ElementType;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
}

const MARK = 40;

// v14 `.lockup`: framed mark with the gold word; stacked in the rail.
const LockupRoot = styled('a')(({ theme }) => {
  const { scale, corner, space } = theme.maker;
  return {
    display: 'flex',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: corner.controlSm,
    color: scale.gold['400'],
    textDecoration: 'none',
    ...touchTarget(MARK),
    '&:focus-visible': focusRing(theme, 'onDark'),
    '[data-layout="rail"] &': { flexDirection: 'column' },
  };
});

const Mark = styled('span')(({ theme }) => {
  const { scale, corner, additive } = theme.maker;
  return {
    display: 'grid',
    placeItems: 'center',
    width: MARK,
    height: MARK,
    boxSizing: 'border-box',
    borderRadius: corner.controlLg,
    border: `1px solid ${scale.gold['400']}`,
    background: additive.shell.rail.mark,
    color: additive.shell.onRail,
    '&[data-on-light]': { background: additive.shell.onRail },
    '& img': { width: 24, height: 24 },
  };
});

const Word = styled('span')(({ theme }) => ({
  ...theme.typography.micro,
  '[data-layout="phone"] &': { display: 'none' },
  // Without a word its gap under the mark is room a low window needs.
  '&:empty': { [LOWEST]: { display: 'none' } },
}));

/** The shell's brand slot: the framed mark and product word, linking home. */
export function ShellLockup(props: ShellLockupProps): JSX.Element {
  const { href, label, word, mark, isOnLight, linkComponent = 'a', onClick } = props;
  return (
    <LockupRoot as={linkComponent} href={href} aria-label={label} onClick={onClick}>
      <Mark aria-hidden="true" data-on-light={isOnLight || undefined}>
        {mark}
      </Mark>
      <Word aria-hidden="true">{word}</Word>
    </LockupRoot>
  );
}
