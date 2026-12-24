'use client';

import Popover from '@mui/material/Popover';
import { Button, ColorPicker, SectionCard } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { sameLook, STANDARD_LOOK } from '../../../../_brand/palette';
import { COPY } from './copy';
import { ChooseButton, useDrop } from './PictureButtons';
import * as S from './styles';
import { ThemeField, type ThemeChoice } from './ThemeField';
import type { BrandDraft } from './use-brand';

const SUGGESTED = ['#10515A', '#D9A73E', '#1F2A37', '#2557D6', '#7A1F2B', '#C2410C'];

function LogoField({ brand }: { brand: BrandDraft }): JSX.Element {
  const { logo } = brand.pictures;
  const take = (file: File) => brand.pick('logo', file);
  const drop = useDrop(take);
  return (
    <SectionCard title={COPY.logo} description={COPY.logoHint}>
      <S.PictureDrop {...drop}>
        <S.LogoPlate data-empty={logo === null}>
          {logo === null ? <S.Small>{COPY.noLogo}</S.Small> : <img src={logo} alt={COPY.logoAlt} />}
        </S.LogoPlate>
        <S.Row>
          <ChooseButton label={COPY.chooseLogo} onFile={take} />
          {logo === null ? null : (
            <Button variant="tertiary" size="sm" onClick={() => brand.remove('logo')}>
              {COPY.removeLogo}
            </Button>
          )}
        </S.Row>
      </S.PictureDrop>
    </SectionCard>
  );
}

interface ColorFieldProps {
  label: string;
  hint: string;
  value: string;
  onChange: (color: string) => void;
}

function ColorField({ label, hint, value, onChange }: ColorFieldProps): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  return (
    <SectionCard title={label} description={hint}>
      <S.Swatch
        type="button"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={`${label}, ${value}`}
        onClick={({ currentTarget }) => setAnchor(currentTarget)}
      >
        <i aria-hidden="true" style={{ background: value }} />
        {value}
      </S.Swatch>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: { role: 'dialog', 'aria-label': label, sx: { mt: 1, p: 2, borderRadius: 3 } },
        }}
      >
        <ColorPicker
          label={label}
          value={value}
          onChange={onChange}
          onConfirm={close}
          palette={SUGGESTED}
        />
      </Popover>
    </SectionCard>
  );
}

function BackgroundField({ brand, themes }: BrandFieldsProps): JSX.Element {
  const { background } = brand.pictures;
  const own = themes.find(({ id }) => id === brand.theme)?.picture;
  const take = (file: File) => brand.pick('background', file);
  const drop = useDrop(take);
  return (
    <SectionCard title={COPY.background} description={COPY.backgroundHint}>
      <S.PictureDrop {...drop}>
        <S.Picture src={background ?? own ?? undefined} alt={COPY.backgroundAlt} />
        <S.Row>
          <ChooseButton label={COPY.chooseBackground} onFile={take} />
          {background === null ? null : (
            <Button variant="tertiary" size="sm" onClick={() => brand.remove('background')}>
              {COPY.standardBackground}
            </Button>
          )}
        </S.Row>
      </S.PictureDrop>
    </SectionCard>
  );
}

export interface BrandFieldsProps {
  brand: BrandDraft;
  themes: readonly ThemeChoice[];
}

/** The theme first. The logo and the picture, then the two colors, each on a card of its own. */
export function BrandFields({ brand, themes }: BrandFieldsProps): JSX.Element {
  const { look, setLook } = brand;
  return (
    <S.Fields>
      <ThemeField themes={themes} value={brand.theme} onChange={brand.setTheme} />
      <S.Cards>
        <LogoField brand={brand} />
        <BackgroundField brand={brand} themes={themes} />
        <ColorField
          label={COPY.mainColor}
          hint={COPY.mainHint}
          value={look.mainColor}
          onChange={(mainColor) => setLook({ mainColor })}
        />
        <ColorField
          label={COPY.accentColor}
          hint={COPY.accentHint}
          value={look.accentColor}
          onChange={(accentColor) => setLook({ accentColor })}
        />
      </S.Cards>
      {sameLook(look, STANDARD_LOOK) ? null : (
        <S.Row>
          <Button variant="tertiary" size="sm" onClick={() => setLook(STANDARD_LOOK)}>
            {COPY.standardColors}
          </Button>
        </S.Row>
      )}
    </S.Fields>
  );
}
