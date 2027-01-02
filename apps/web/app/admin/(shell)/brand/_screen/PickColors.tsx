'use client';

import Popover from '@mui/material/Popover';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Button, ColorPicker } from '@open-lms/maker-ui';
import type { BrandLook } from '@open-lms/contracts';
import { useEffect, useState, type RefObject } from 'react';
import { drawnLook, paletteOf, STANDARD_LOOK } from '../../../../_brand/palette';
import { COLOR_LABELS, useDone } from '../../../_brand/ColorCard';
import { VisuallyHidden } from '../../../_ui/parts';
import type { ColorEdits } from './palettes';
import * as S from './picker-styles';

type Field = keyof BrandLook;
interface Props {
  anchor: RefObject<HTMLElement | null>;
  field: Field;
  setField: (field: Field) => void;
  look: BrandLook;
  colors: readonly string[];
  change: (patch: ColorEdits) => void;
  /** Keeps the colors. */
  close: () => void;
  /** Puts back those from before. */
  cancel: () => void;
}

// A phone keyboard can shrink only the visual viewport, leaving 100dvh unchanged.
function useSheet(phone: boolean) {
  // The popover mounts in a portal after its parent has rendered.
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!phone || !viewport || !node) {
      return;
    }
    const fit = () => {
      const bottom = window.innerHeight - viewport.height - viewport.offsetTop;
      node.style.setProperty('--keyboard', Math.max(0, bottom) + 'px');
      node.style.setProperty('--available', viewport.height + 'px');
      node.querySelector('input:focus')?.scrollIntoView?.({ block: 'nearest' });
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, [node, phone]);
  return setNode;
}

function Switch({ field, setField, look }: Props) {
  const pair = drawnLook(look);
  return (
    <S.Switch>
      {(['mainColor', 'accentColor'] as const).map((key) => (
        <button type="button" key={key} aria-pressed={field === key} onClick={() => setField(key)}>
          <i style={{ background: pair[key] }} />
          {key === 'mainColor' ? 'Main' : 'Second'}
        </button>
      ))}
    </S.Switch>
  );
}

function colorControls(props: Props) {
  const { field, look, colors, change } = props;
  const main = field === 'mainColor';
  const value = drawnLook(look)[field];
  const palette = paletteOf(look);
  const darker = value !== (main ? palette.action : palette.accent);
  const pick = (color: string) => change({ [field]: color });
  const reset = () => change(main ? { mainColor: STANDARD_LOOK.mainColor } : { accentColor: null });
  return { field, look, colors, main, value, darker, pick, reset };
}

function Controls(props: Props) {
  const { field, look, colors, main, value, darker, pick, reset } = colorControls(props);
  const { card, done, valid } = useDone(props.close);
  const [revision, setRevision] = useState(0);
  const switchTo = (next: Field) => {
    if (valid()) {
      props.setField(next);
    }
  };
  const startOver = () => {
    reset();
    setRevision((n) => n + 1);
  };
  return (
    <S.Card ref={card}>
      <Switch {...props} setField={switchTo} />
      <ColorPicker
        key={field + revision}
        label={<VisuallyHidden>{main ? 'Main color' : 'Second color'}</VisuallyHidden>}
        labels={{ ...COLOR_LABELS, palette: 'From your website' }}
        value={value}
        onChange={pick}
        onConfirm={props.close}
        palette={colors}
        hexAction={<Button onClick={done}>Done</Button>}
      />
      <S.Footer data-colors={colors.length > 0}>
        <span role="status">{darker ? 'Shown a little darker so words stay readable.' : ''}</span>
        {look[field] !== STANDARD_LOOK[field] && (
          <Button variant="tertiary" onClick={startOver}>
            Reset
          </Button>
        )}
      </S.Footer>
    </S.Card>
  );
}

export function PickColors(props: Props) {
  const phone = useMediaQuery('(max-width: 700px)', { noSsr: true });
  const ref = useSheet(phone);
  return (
    <Popover
      open
      onClose={(_, reason) => (reason === 'escapeKeyDown' ? props.cancel() : props.close())}
      transitionDuration={0}
      anchorEl={() => props.anchor.current!}
      anchorReference={phone ? 'none' : 'anchorEl'}
      anchorOrigin={{ vertical: -25, horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: -53 }}
      slotProps={{
        paper: { ref, role: 'dialog', 'aria-modal': true, 'aria-label': 'Colors', sx: S.paper },
      }}
    >
      <Controls {...props} />
    </Popover>
  );
}
