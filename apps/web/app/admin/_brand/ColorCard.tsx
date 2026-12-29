'use client';

import Popover, { type PopoverProps } from '@mui/material/Popover';
import { type Theme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Button, ColorPicker } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { buttonOf } from './button-color';
import * as S from './color-card-styles';
import { useLogoColors } from './use-logo-colors';

const COPY = {
  shade: 'Shade and brightness',
  hue: 'Hue',
  code: 'Color code',
  badCode: 'Use a code like #1A2B3C.',
  fromLogo: 'From your logo',
  sample: 'How buttons will look',
  button: 'Button',
  darker: 'Made a little darker so text is easy to read.',
  done: 'Done',
} as const;
export const COLOR_LABELS = {
  shade: COPY.shade,
  hue: COPY.hue,
  hex: COPY.code,
  invalidHex: COPY.badCode,
  palette: COPY.fromLogo,
};

/** Between the card and its button, which stays in sight. */
const GAP = 12;

const cream = (scale: Theme['maker']['scale'], part: number) =>
  `color-mix(in srgb, ${scale.paper['200']} ${part}%, transparent)`;
/** Cream glass, so the page is still felt behind it. */
const glass = ({ maker: { scale } }: Theme) => ({
  borderRadius: '24px',
  border: `1px solid color-mix(in srgb, ${scale.gold['200']} 60%, transparent)`,
  background: cream(scale, 84),
  backdropFilter: 'blur(22px) saturate(1.4)',
  boxShadow: `0 24px 60px color-mix(in srgb, ${scale.teal['900']} 22%, transparent)`,
});
/** On a phone it rises from the bottom edge. */
const sheet = (theme: Theme) => ({
  ...glass(theme),
  top: 'auto',
  right: 0,
  bottom: 0,
  left: 0,
  maxWidth: 'none',
  borderRadius: '26px 26px 0 0',
  background: cream(theme.maker.scale, 93),
});

/** Beside its button on a wide screen; on a phone along the bottom. */
function usePlace(anchor: HTMLElement, label: string): Partial<PopoverProps> {
  const phone = useMediaQuery(S.PHONE, { noSsr: true });
  const still = useMediaQuery('(prefers-reduced-motion: reduce)', { noSsr: true });
  const paper = { role: 'dialog', 'aria-label': label, 'aria-modal': true } as const;
  return {
    transitionDuration: still ? 0 : undefined,
    anchorEl: anchor,
    anchorReference: phone ? 'none' : 'anchorEl',
    anchorOrigin: { vertical: 'center', horizontal: 'right' },
    transformOrigin: { vertical: 'center', horizontal: -GAP },
    slotProps: { paper: { ...paper, sx: phone ? sheet : glass } },
  };
}

function Sample({ color, onDone }: { color: string; onDone: () => void }): JSX.Element {
  const { fill, words, darker } = buttonOf(color);
  return (
    <>
      <S.Sample>
        {COPY.sample}
        <i style={{ background: fill, color: words }}>{COPY.button}</i>
      </S.Sample>
      <S.Note role="status" hidden={!darker}>
        {darker ? COPY.darker : ''}
      </S.Note>
      <Button fullWidth onClick={onDone}>
        {COPY.done}
      </Button>
    </>
  );
}

export interface ColorCardProps {
  anchor: HTMLElement;
  label: string;
  value: string;
  logo: string | null;
  onChange: (color: string) => void;
  onPreview?: (color?: string) => void;
  onClose: () => void;
}

export function useDone(onClose: () => void) {
  const card = useRef<HTMLDivElement>(null);
  const valid = () => {
    const wrong = card.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    // A code that is no color must be seen, not quietly dropped.
    wrong?.focus();
    return !wrong;
  };
  const done = () => {
    if (valid()) {
      onClose();
    }
  };
  return { card, done, valid };
}

function useColorPreview({ value, onPreview, onChange, onClose }: ColorCardProps) {
  const [before] = useState(value);
  const pending = useRef<string | undefined>(undefined);
  const change = (color: string) => {
    pending.current = color;
    (onPreview ?? onChange)(color);
  };
  const close = (cancel = false) => {
    if (onPreview) {
      onPreview(undefined);
      if (!cancel && pending.current) {
        onChange(pending.current);
      }
    } else if (cancel) {
      onChange(before);
    }
    onClose();
  };
  return { change, close, confirm: () => close() };
}

/** Escape drops only the preview, leaving any website suggestions in the draft. */
export function ColorCard(props: ColorCardProps): JSX.Element {
  const { anchor, label, value, logo } = props;
  const logoColors = useLogoColors(logo);
  const { change, close, confirm } = useColorPreview(props);
  const { card, done } = useDone(confirm);
  const place = usePlace(anchor, label);

  return (
    <Popover open {...place} onClose={(_, reason) => close(reason === 'escapeKeyDown')}>
      <S.Card ref={card}>
        <ColorPicker
          label={label}
          labels={COLOR_LABELS}
          value={value}
          palette={logoColors}
          onChange={change}
          onConfirm={confirm}
        />
        <Sample color={value} onDone={done} />
      </S.Card>
    </Popover>
  );
}
