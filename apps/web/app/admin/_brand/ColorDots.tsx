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
  { name: 'Ink', value: '#1D2424', shown: '#1D2424' },
] as const;
const OWN = 'Your own color';
const SIZE = 44;

const Row = styled('div')({ display: 'flex', flexWrap: 'wrap', gap: 13 });
const Radios = styled('div')({ display: 'flex', gap: 13 });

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

const Dot = styled('label')(({ theme: { maker } }) => ({
  ...dot,
  border: `1px solid ${maker.border.input}`,
  '&:has(:checked)': { border: `2px solid ${maker.scale.teal['700']}`, padding: 2 },
  '&:has(:focus-visible)': { outline: `3px solid ${maker.border.focused}`, outlineOffset: 2 },
  '& > i': { display: 'block', height: '100%', borderRadius: '50%' },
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
  '& > i': { width: '100%', height: '100%', borderRadius: '50%' },
}));

export interface ColorDotsProps {
  /** Id of the words that name the group. */
  labelledBy: string;
  value: string;
  /** The company's logo, for colors that are already theirs. */
  logo: string | null;
  disabled?: boolean;
  onChange: (color: string) => void;
}

type OwnProps = Omit<ColorDotsProps, 'labelledBy'> & { set: boolean };

/** A "+" until a color of their own is chosen; from then on that color, to open again. */
function OwnColor({ value, set, logo, disabled, onChange }: OwnProps): JSX.Element {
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
      </Own>
      {anchor ? (
        <ColorCard
          {...{ anchor, value, logo, onChange }}
          label={OWN}
          onClose={() => setAnchor(null)}
        />
      ) : null}
    </>
  );
}

/** Three colors that go well with the pages, and any other. */
export function ColorDots(props: ColorDotsProps): JSX.Element {
  const { labelledBy, value, logo, disabled = false, onChange } = props;
  const group = useId();
  const isDot = DOTS.some((one) => one.value === value);
  return (
    <Row>
      <Radios role="radiogroup" aria-labelledby={labelledBy}>
        {DOTS.map((one) => (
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
          </Dot>
        ))}
      </Radios>
      <OwnColor {...{ value, logo, disabled, onChange }} set={!isDot} />
    </Row>
  );
}
