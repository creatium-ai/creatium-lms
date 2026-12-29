'use client';

import { SectionCard } from '@open-lms/maker-ui';
import type { StaticImageData } from 'next/image';
import { useId, type JSX } from 'react';
import adminHome from '../../../_ui/photos/home.webp';
import { SIGN_IN_PHOTO } from '../../../_entry/photo';
import { ColorDots } from '../../../_brand/ColorDots';
import { CompanyFontCard } from '../_font/CompanyFontCard';
import { useInstallIcon } from '../../../../_brand/TabIcon';
import { COPY, PICTURE_NAMES } from './copy';
import { NotLiveYet } from './LiveState';
import { PictureRow } from './PictureRow';
import * as S from './styles';
import { ThemeField, type ThemeChoice } from './ThemeField';
import type { BrandDraft } from './use-brand';
import type { Website } from './use-website';
import { WebsitePreview } from './WebsitePreview';

const PICTURES = ['background', 'adminHome'] as const;
const ADMIN_HOME_PHOTO = (adminHome as StaticImageData).src;

export interface BrandFieldsProps {
  brand: BrandDraft;
  site: Website;
  themes: readonly ThemeChoice[];
  logo: string;
  ownAddress?: boolean;
  previewFonts?: boolean;
}

function Color({ brand, site }: Pick<BrandFieldsProps, 'brand' | 'site'>) {
  const id = useId();
  return (
    <SectionCard
      title={
        <>
          <span id={id}>{COPY.color}</span>
          <NotLiveYet unless={!brand.changes.includes('look')} />
        </>
      }
    >
      <ColorDots
        labelledBy={id}
        value={brand.look.mainColor}
        logo={brand.pictures.logo}
        suggestions={site.found?.colors ?? []}
        onChange={brand.setColor}
      />
    </SectionCard>
  );
}

function Logo({ brand, site, logo }: Pick<BrandFieldsProps, 'brand' | 'site' | 'logo'>) {
  const installIcon = useInstallIcon();
  return (
    <SectionCard title={COPY.logo}>
      <PictureRow brand={brand} site={site} kind="logo" name={COPY.yourLogo} original={logo} />
      <PictureRow
        brand={brand}
        site={site}
        kind="icon"
        name={COPY.icon}
        original={brand.pictures.logo ?? installIcon}
      />
    </SectionCard>
  );
}

export function BrandFields(props: BrandFieldsProps): JSX.Element {
  const { brand, site, themes, logo, ownAddress, previewFonts } = props;
  const standard = themes.find(({ id }) => id === brand.theme)?.picture ?? null;
  const originals = { signIn: SIGN_IN_PHOTO, background: standard, adminHome: ADMIN_HOME_PHOTO };
  const kinds = ownAddress ? (['signIn', ...PICTURES] as const) : PICTURES;
  return (
    <S.Groups>
      <WebsitePreview site={site} />
      <S.Columns>
        <S.Groups>
          <Logo brand={brand} site={site} logo={logo} />
          <Color brand={brand} site={site} />
          <CompanyFontCard preview={previewFonts} draft={brand.font} busy={brand.busy} />
        </S.Groups>
        <S.Groups>
          <ThemeField
            themes={themes}
            look={brand.look}
            value={brand.theme}
            live={brand.liveTheme}
            onChange={brand.setTheme}
          />
          <SectionCard title={COPY.pictures}>
            {kinds.map((kind) => (
              <PictureRow
                key={kind}
                {...{ brand, site, kind }}
                name={PICTURE_NAMES[kind]}
                original={originals[kind]}
              />
            ))}
          </SectionCard>
        </S.Groups>
      </S.Columns>
    </S.Groups>
  );
}
