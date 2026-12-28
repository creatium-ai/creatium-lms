'use client';

import type { StaticImageData } from 'next/image';
import { useState, type JSX } from 'react';
import adminHome from '../../courses/_cover/photos/laptop-window.webp';
import signIn from '../../courses/_cover/photos/team-table.webp';
import learnerHome from '../../courses/_cover/photos/two-people-plans.webp';
import { previewLook, type ColorEdits } from './palettes';
import { Colors } from './Colors';
import { CompanyFontCard } from '../_font/CompanyFontCard';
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
const examples = {
  signIn: (signIn as StaticImageData).src,
  background: (learnerHome as StaticImageData).src,
  adminHome: (adminHome as StaticImageData).src,
};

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
  return (
    <>
      <PictureRow brand={brand} site={site} kind="logo" name={COPY.yourLogo} original={logo} />
      <PictureRow
        brand={brand}
        site={site}
        kind="icon"
        name={COPY.icon}
        original={brand.pictures.logo ?? installIcon}
      />
    </>
  );
}

function Pictures({ themes, brand, site, ownAddress }: BrandFieldsProps) {
  const standard = themes.find(({ id }) => id === brand.theme)?.picture;
  const originals = {
    ...examples,
    background: brand.theme === 'paper' ? examples.background : (standard ?? examples.background),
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
