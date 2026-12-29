'use client';

import { styled } from '@mui/material/styles';
import { PlusIcon } from '@open-lms/maker-ui';
import { useId, useState, type JSX } from 'react';
import { STANDARD_LOOK } from '../../_brand/palette';
import { ColorCard } from './ColorCard';

/** `shown` is what the dot is drawn in: the standard look's menu, for the standard look. */
const DOTS = [
  { name: 'Teal', value: STANDARD_LOOK.mainColor, shown: '#10444B' },
  { name: 'Gold', value: '#E0A63A', shown: '#E0A63A' },
  { name: 'Black', value: '#1D2424', shown: '#1D2424' },
] as const;
const OWN = 'Your own color';
/** On a page that has room for the names of the colors. */
const OWN_SHORT = 'Your own';
const SIZE = 44;

/** Room for the longest name under a dot. */
const NAMED_GAP = 24;

const Row = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 13,
  '&[data-named]': { gap: NAMED_GAP, paddingBottom: 24 },
  '&[data-named] > div': { gap: NAMED_GAP },
});
const Radios = styled('div')({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 13,
  '&[data-inline]': { display: 'contents' },
});

/** The color itself, which is kept where the system draws all others its own way. */
const paint = { height: '100%', borderRadius: '50%', forcedColorAdjust: 'none' } as const;

const dot = {
  position: 'relative',
  boxSizing: 'border-box',
  width: SIZE,
  height: SIZE,
  flex: 'none',
  padding: 3,
  borderRadius: '50%',
  cursor: 'pointer',
} as const;

/** Below its dot, and a part of it: a click on the name takes the color too. */
const Name = styled('span')(({ theme }) => ({
  ...theme.typography.caption,
  position: 'absolute',
  top: `calc(100% + ${theme.maker.space.xxs}px)`,
  left: '50%',
  transform: 'translateX(-50%)',
  whiteSpace: 'nowrap',
  color: theme.maker.text.secondary,
  'input:checked ~ &, [data-set] > &': {
    // As far below as the others, though the ring of its dot is thicker.
    top: `calc(100% + ${theme.maker.space.xxs + 1}px)`,
    color: theme.maker.text.primary,
    fontWeight: 600,
  },
}));

const Dot = styled('label')(({ theme: { maker } }) => ({
  ...dot,
  border: `1px solid ${maker.border.input}`,
  '&:has(:checked)': { border: `2px solid ${maker.scale.teal['700']}`, padding: 2 },
  '&:has(:focus-visible)': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& > i': { ...paint, display: 'block' },
  '& > input': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    margin: 0,
    opacity: 0,
    cursor: 'pointer',
  },
}));

const Own = styled('button')(({ theme: { maker } }) => ({
  ...dot,
  display: 'grid',
  placeItems: 'center',
  border: `1px solid ${maker.border.input}`,
  background: maker.surface.card,
  color: maker.scale.teal['700'],
  '&[data-set]': { border: `2px solid ${maker.scale.teal['700']}`, padding: 2 },
  '&:focus-visible': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& > i': { ...paint, width: '100%' },
}));

export interface ColorDotsProps {
  /** Id of the words that name the group. */
  labelledBy: string;
  value: string;
  /** The company's logo, for colors that are already theirs. */
  logo: string | null;
  disabled?: boolean;
  /** Shows the name of each color under it. */
  named?: boolean;
  suggestions?: readonly string[];
  onChange: (color: string) => void;
  onPreview?: (color?: string) => void;
}

type OwnProps = Omit<ColorDotsProps, 'labelledBy'> & { set: boolean };

/** A "+" until a color of their own is chosen; from then on that color, to open again. */
function OwnColor(props: OwnProps): JSX.Element {
  const { value, set, logo, disabled, named, onChange, onPreview } = props;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Own
        type="button"
        title={OWN}
        aria-label={set ? `${OWN}, ${value}` : OWN}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        data-set={set || undefined}
        disabled={disabled}
        onClick={({ currentTarget }) => setAnchor(currentTarget)}
      >
        {set ? <i style={{ background: value }} /> : <PlusIcon size={18} />}
        {named ? <Name aria-hidden="true">{OWN_SHORT}</Name> : null}
      </Own>
      {anchor ? (
        <ColorCard
          {...{ anchor, value, logo, onChange, onPreview }}
          label={OWN}
          onClose={() => setAnchor(null)}
        />
      ) : null}
    </>
  );
}

/** Three colors that go well with the pages, and any other. */
export function ColorDots(props: ColorDotsProps): JSX.Element {
  const { labelledBy, value, disabled = false, named = false, onChange } = props;
  const group = useId();
  const dots = props.suggestions?.length
    ? props.suggestions.map((color) => ({ name: color, value: color, shown: color }))
    : DOTS;
  const isDot = dots.some((one) => one.value === value);
  return (
    <Row data-named={named || undefined}>
      <Radios
        data-inline={props.suggestions && true}
        role="radiogroup"
        aria-labelledby={labelledBy}
      >
        {dots.map((one) => (
          <Dot key={one.name} title={one.name}>
            <i aria-hidden="true" style={{ background: one.shown }} />
            <input
              type="radio"
              name={group}
              aria-label={one.name}
              checked={one.value === value}
              disabled={disabled}
              onChange={() => onChange(one.value)}
            />
            {named ? <Name aria-hidden="true">{one.name}</Name> : null}
          </Dot>
        ))}
      </Radios>
      <OwnColor {...props} set={!isDot} />
    </Row>
  );
}
