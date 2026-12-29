'use client';

import type { StaticImageData } from 'next/image';
import { useState, type JSX } from 'react';
import { SIGN_IN_PHOTO } from '../../../_entry/photo';
import adminHome from '../../../_ui/photos/home.webp';
import { previewLook, type ColorEdits } from './palettes';
import { Colors } from './Colors';
import { CompanyFontCard } from '../_font/CompanyFontCard';
import { useTabLogo } from '../../../../_brand/tab-logo';
import { useInstallIcon } from '../../../../_brand/TabIcon';
import { COPY, PICTURE_NAMES } from './copy';
import { Group, Tiles } from './theme-styles';
import { PictureRow } from './PictureRow';
import * as S from './styles';
import { ThemeField, type ThemeChoice } from './ThemeField';
import type { BrandDraft } from './use-brand';
import type { Website } from './use-website';
import { WebsitePreview } from './WebsitePreview';

const PICTURES = ['background', 'adminHome'] as const;

export interface BrandFieldsProps {
  brand: BrandDraft;
  site: Website;
  themes: readonly ThemeChoice[];
  logo: string;
  ownAddress?: boolean;
  previewFonts?: boolean;
}

function Logo({ brand, site, logo }: Pick<BrandFieldsProps, 'brand' | 'site' | 'logo'>) {
  const installIcon = useInstallIcon();
  const tabLogo = useTabLogo(brand.pictures.logo);
  return (
    <>
      <PictureRow brand={brand} site={site} kind="logo" name={COPY.yourLogo} original={logo} />
      <PictureRow
        brand={brand}
        site={site}
        kind="icon"
        name={COPY.icon}
        original={tabLogo ?? installIcon}
      />
    </>
  );
}

function Pictures({ themes, brand, site, ownAddress }: BrandFieldsProps) {
  const originals = {
    signIn: SIGN_IN_PHOTO,
    adminHome: (adminHome as StaticImageData).src,
    // Paper and Atlas share a texture, not a home photo.
    background:
      brand.theme === 'studio'
        ? (themes.find(({ id }) => id === brand.theme)?.picture ?? null)
        : null,
  };
  const kinds = ownAddress ? (['signIn', ...PICTURES] as const) : PICTURES;
  return (
    <Group aria-label={COPY.pictures}>
      <h2>{COPY.pictures}</h2>
      <Tiles>
        {kinds.map((kind) => (
          <PictureRow
            key={kind}
            {...{ brand, site, kind }}
            name={PICTURE_NAMES[kind]}
            original={originals[kind]}
          />
        ))}
      </Tiles>
    </Group>
  );
}
export function BrandFields(props: BrandFieldsProps): JSX.Element {
  const { brand, site, themes, logo, previewFonts } = props;
  const [preview, setPreview] = useState<ColorEdits>({});
  const look = previewLook(brand.look, preview, brand.explicitGold);
  const themeProps = {
    themes,
    look,
    value: brand.theme,
    live: brand.liveTheme,
    onChange: brand.setTheme,
  };
  return (
    <>
      <WebsitePreview site={site} />
      <S.Columns>
        <S.Card aria-label="Brand settings">
          <Logo brand={brand} site={site} logo={logo} />
          <Colors {...{ brand, site, look, preview, setPreview }} />
          <CompanyFontCard preview={previewFonts} draft={brand.font} busy={brand.busy} />
        </S.Card>
        <S.Groups>
          <ThemeField {...themeProps} />
          <Pictures {...props} />
        </S.Groups>
      </S.Columns>
    </>
  );
}
