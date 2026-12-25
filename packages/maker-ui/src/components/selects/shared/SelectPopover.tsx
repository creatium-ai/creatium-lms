import Popper from '@mui/material/Popper';
import { styled, useTheme } from '@mui/material/styles';
import { useEffect, useRef } from 'react';
import type { FocusEvent, JSX, KeyboardEvent, ReactNode, RefObject } from 'react';
import { useMotionReduced } from '../../../motion/shared/MotionPreference';
import { useLayer } from '../../internal';
import { fitPopover, isCramped } from './popoverFit';
import type { TriggerSpace } from './popoverFit';
import { useOwnHeight } from './useOwnHeight';

// v14 `.pm-picker` height cap when there is room.
const PAPER_MAX_HEIGHT = 390;

// v14 `.lb` / `.pm-picker`: overlay paper, hairline edge, popover shadow, quick drop-in.
const Paper = styled('div')(({ theme }) => {
  const { surface, border, input, shadows, motion } = theme.maker;
  return {
    display: 'flex',
    flexDirection: 'column',
    maxHeight: `min(${PAPER_MAX_HEIGHT}px, calc(100vh - ${theme.maker.space.xl}px))`,
    overflow: 'hidden',
    boxSizing: 'border-box',
    background: surface.overlay,
    border: `1px solid ${border.default}`,
    borderRadius: input.radius.popover,
    boxShadow: shadows.popover,
    '@keyframes makerSelectIn': { from: { opacity: 0, transform: 'translateY(-4px)' } },
    '&[data-motion="on"]': {
      animation: `makerSelectIn ${motion.duration.quick}ms ${motion.easing.standard}`,
    },
  };
});

const MODIFIERS = [
  { name: 'offset', options: { offset: [0, 6] } },
  { name: 'flip', options: { padding: 8 } },
  { name: 'preventOverflow', options: { padding: 8 } },
];
// With no room on either side, the paper slides over its trigger to stay whole on screen.
const OVER_TRIGGER = [
  ...MODIFIERS.slice(0, 2),
  { name: 'preventOverflow', options: { padding: 8, altAxis: true, tether: false } },
];

export interface SelectPopoverProps {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  /** Paper width in px. */
  width: number;
  /** Room around the trigger; the paper opens on the side that fits and caps its height to it. */
  space: TriggerSpace;
  /**
   * Picks the side by how tall the content is, not by how tall it may get. For content that is
   * whole when it opens: a list that is searched or loaded would no longer fit its side.
   */
  measured?: boolean;
  /** Closes on a press outside the trigger and the paper. */
  onDismiss: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onBlur?: (event: FocusEvent<HTMLDivElement>) => void;
  children: ReactNode;
}

function useOutsidePress(
  open: boolean,
  inside: RefObject<HTMLElement | null>[],
  onPress: () => void,
) {
  const latest = useRef(onPress);
  latest.current = onPress;
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onDown = (event: MouseEvent): void => {
      const target = event.target as Node;
      if (!inside.some((ref) => ref.current?.contains(target))) {
        latest.current();
      }
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [open, inside]);
}

/** The side and the height cap; a paper to be measured has no cap until it was. */
function useFit(
  { space, measured = false }: SelectPopoverProps,
  paper: RefObject<HTMLDivElement | null>,
) {
  const [height, ref] = useOwnHeight(paper);
  // Zero is a page that is not laid out, as in a test: nothing to go by.
  const needs = (measured && height) || PAPER_MAX_HEIGHT;
  const { placement, maxHeight } = fitPopover(space, PAPER_MAX_HEIGHT, needs);
  return {
    ref,
    placement,
    maxHeight: measured && height === null ? undefined : maxHeight,
    modifiers: isCramped(space, needs) ? OVER_TRIGGER : MODIFIERS,
  };
}

/** The floating paper under a select trigger; opens above when that side is roomier and never runs off screen. */
export function SelectPopover(props: SelectPopoverProps): JSX.Element {
  const { open, anchor, width, onDismiss, onKeyDown, onBlur, children } = props;
  const theme = useTheme();
  const reduced = useMotionReduced();
  const paper = useRef<HTMLDivElement>(null);
  const fit = useFit(props, paper);
  const inside = useRef([anchor, paper]).current;
  useOutsidePress(open, inside, onDismiss);
  // A layer while open, so a Dialog underneath lets focus into the paper (its search field).
  useLayer(open);
  return (
    <Popper
      role="presentation"
      open={open}
      anchorEl={anchor.current}
      placement={fit.placement}
      modifiers={fit.modifiers}
      style={{ zIndex: theme.zIndex.modal + 1 }}
    >
      <Paper
        ref={fit.ref}
        style={{ width, maxHeight: fit.maxHeight }}
        data-motion={reduced ? 'off' : 'on'}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      >
        {children}
      </Paper>
    </Popper>
  );
}
