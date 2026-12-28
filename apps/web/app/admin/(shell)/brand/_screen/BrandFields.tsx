'use client';

import { SectionCard } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import { useId, type JSX } from 'react';
import adminHome from '../../../_ui/photos/home.webp';
import { SIGN_IN_PHOTO } from '../../../_entry/photo';
import { ColorDots } from '../../../_brand/ColorDots';
import { CompanyFontCard } from '../_font/CompanyFontCard';
import { ColorSample } from './ColorSample';
import * as C from './color-styles';
import { COPY, PICTURE_NAMES, PICTURE_PLACES } from './copy';
import { NotLiveYet, PartTitle } from './LiveState';
import { PictureRow } from './PictureRow';
import * as S from './styles';
import { ThemeField, type ThemeChoice } from './ThemeField';
import type { PartOf } from './unpublished';
import type { BrandDraft } from './use-brand';
import { WebsitePreview } from './WebsitePreview';

const PICTURES = ['background', 'adminHome'] as const;
const ADMIN_HOME_PHOTO = (adminHome as StaticImageData).src;

export interface BrandFieldsProps {
  brand: BrandDraft;
  themes: readonly ThemeChoice[];
  /** The logo people see until the organisation has its own. */
  logo: string;
  /** Companies have addresses of their own here, so a sign-in page can have its own picture. */
  ownAddress?: boolean;
  /** With private storage off, allow only the local design preview. */
  previewFonts?: boolean;
}

const isLiveIn = (brand: BrandDraft) => (part: PartOf) => !brand.changes.includes(part);

function Pictures({ brand, themes, ownAddress }: Omit<BrandFieldsProps, 'logo'>): JSX.Element {
  const standard = themes.find(({ id }) => id === brand.theme)?.picture ?? null;
  const originals = { signIn: SIGN_IN_PHOTO, background: standard, adminHome: ADMIN_HOME_PHOTO };
  const kinds = ownAddress ? (['signIn', ...PICTURES] as const) : PICTURES;
  const isLive = isLiveIn(brand);
  return (
    <SectionCard title={<PartTitle>{COPY.pictures}</PartTitle>} description={COPY.picturesHint}>
      <S.Tiles>
        {kinds.map((kind) => (
          <PictureRow
            key={kind}
            brand={brand}
            kind={kind}
            name={PICTURE_NAMES[kind]}
            place={PICTURE_PLACES[kind]}
            tile
            isLive={isLive(kind)}
            original={originals[kind]}
          />
        ))}
      </S.Tiles>
    </SectionCard>
  );
}

function LogoAndColor({ brand, logo }: Pick<BrandFieldsProps, 'brand' | 'logo'>): JSX.Element {
  const id = useId();
  const isLive = isLiveIn(brand);
  const { mainColor } = brand.look;
  return (
    <SectionCard
      title={<PartTitle>{COPY.logoAndColor}</PartTitle>}
      description={COPY.logoAndColorHint}
    >
      <PictureRow
        brand={brand}
        kind="logo"
        name={COPY.yourLogo}
        original={logo}
        isLive={isLive('logo')}
      />
      <C.Rule />
      <C.ColorName>
        <span id={id}>{COPY.color}</span>
        <NotLiveYet unless={isLive('look')} />
      </C.ColorName>
      <C.ColorRow>
        <ColorDots
          labelledBy={id}
          value={mainColor}
          logo={brand.pictures.logo}
          named
          onChange={brand.setColor}
        />
        <ColorSample color={mainColor} />
      </C.ColorRow>
    </SectionCard>
  );
}

/** Keep website suggestions and the manual choices in one column. */
export function BrandFields({ logo, previewFonts, ...rest }: BrandFieldsProps): JSX.Element {
  const { brand, themes } = rest;
  return (
    <S.Groups>
      <section aria-label="Website suggestions">
        <WebsitePreview brand={brand} ownAddress={rest.ownAddress} />
      </section>
      <ThemeField
        themes={themes}
        look={brand.look}
        value={brand.theme}
        live={brand.liveTheme}
        onChange={brand.setTheme}
      />
      <LogoAndColor brand={brand} logo={logo} />
      <CompanyFontCard preview={previewFonts} draft={brand.font} busy={brand.busy} />
      <Pictures {...rest} />
    </S.Groups>
  );
}
