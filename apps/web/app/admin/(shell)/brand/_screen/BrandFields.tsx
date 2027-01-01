'use client';

import type { LearnerLayout } from '@open-lms/contracts';
import type { StaticImageData } from 'next/image';
import type { JSX } from 'react';
import { SIGN_IN_PHOTO } from '../../../_entry/photo';
import adminHome from '../../../_ui/photos/home.webp';
import { Colors } from './Colors';
import { LayoutField } from './LayoutField';
import { CompanyFontCard } from '../_font/CompanyFontCard';
import { useTabLogo } from '../../../../_brand/tab-logo';
import { useInstallIcon } from '../../../../_brand/TabIcon';
import { COPY, PICTURE_NAMES } from './copy';
import { Group, Tiles } from './theme-styles';
import { PictureRow } from './PictureRow';
import { SaveNote } from './SaveNote';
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
  layout?: LearnerLayout;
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

const themePicture = ({ themes, brand }: Pick<BrandFieldsProps, 'themes' | 'brand'>) =>
  themes.find(({ id }) => id === brand.theme)?.picture ?? null;

function Pictures({ themes, brand, site, ownAddress }: BrandFieldsProps) {
  const originals = {
    signIn: SIGN_IN_PHOTO,
    adminHome: (adminHome as StaticImageData).src,
    // Paper and Atlas share a texture, not a home photo.
    background: brand.theme === 'studio' ? themePicture({ themes, brand }) : null,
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
  const themeProps = {
    themes,
    state: <SaveNote brand={brand} of="theme" />,
    look: brand.look,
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
          <Colors brand={brand} site={site} />
          <CompanyFontCard preview={previewFonts} draft={brand.font} busy={brand.busy} />
        </S.Card>
        <S.Groups>
          <ThemeField {...themeProps} />
          <LayoutField
            saved={props.layout}
            theme={brand.theme}
            look={brand.look}
            own={brand.pictures.background}
            standard={themePicture(props)}
          />
          <Pictures {...props} />
        </S.Groups>
      </S.Columns>
    </>
  );
}
